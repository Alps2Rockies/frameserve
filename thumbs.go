package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/draw"
	"image/jpeg"
	_ "image/png"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Resized copies of large photos, used when many are on screen at once.
// Originals are only ever read.
const (
	thumbSide      = 800       // longest side in compressed mode, in pixels
	xtraSide       = 400       // and in Xtra Compressed
	ultraSide      = 200       // and in Ultra Compressed
	thumbQuality   = 85        // JPEG quality
	thumbMaxPixels = 100 << 20 // bigger originals are served as they are
	thumbWorkers   = 2         // photos resized at the same time
)

type thumbnailer struct {
	dir   string
	slots chan struct{}

	mu       sync.Mutex
	inflight map[string]chan struct{} // closed when that photo is done
	original map[string]bool          // photos that need no resized copy
	warned   bool

	limit   func() int64 // most bytes to keep on disk
	cacheMu sync.Mutex   // guards used and changes to the files
	used    int64        // bytes on disk
}

func newThumbnailer(dir string, limit func() int64) *thumbnailer {
	t := &thumbnailer{
		dir:      dir,
		limit:    limit,
		slots:    make(chan struct{}, thumbWorkers),
		inflight: map[string]chan struct{}{},
		original: map[string]bool{},
	}
	t.prune()
	return t
}

// serve sends a resized copy of the photo, or the original if it needs none.
func (t *thumbnailer) serve(w http.ResponseWriter, r *http.Request, full string, fi os.FileInfo) {
	side := thumbSide
	switch r.URL.Query().Get("size") {
	case strconv.Itoa(xtraSide):
		side = xtraSide
	case strconv.Itoa(ultraSide):
		side = ultraSide
	}
	sum := sha256.Sum256(fmt.Appendf(nil, "%s|%d|%d|%d", full, fi.Size(), fi.ModTime().UnixNano(), side))
	key := hex.EncodeToString(sum[:])
	cached := filepath.Join(t.dir, key+".jpg")

	sendOriginal := func() {
		if ct := mime.TypeByExtension(strings.ToLower(filepath.Ext(full))); ct != "" {
			w.Header().Set("Content-Type", ct)
		}
		http.ServeFile(w, r, full)
	}

	for {
		// Once open, the copy can be sent even if the cache is cleared meanwhile.
		if f, err := os.Open(cached); err == nil {
			defer f.Close()
			w.Header().Set("Content-Type", "image/jpeg")
			http.ServeContent(w, r, "", fi.ModTime(), f)
			return
		}
		t.mu.Lock()
		if t.original[key] {
			t.mu.Unlock()
			sendOriginal()
			return
		}
		wait, busy := t.inflight[key]
		if !busy {
			wait = make(chan struct{})
			t.inflight[key] = wait
			t.mu.Unlock()
			break
		}
		t.mu.Unlock()
		select {
		case <-wait:
		case <-r.Context().Done():
			return
		}
	}

	done := func() {
		t.mu.Lock()
		close(t.inflight[key])
		delete(t.inflight, key)
		t.mu.Unlock()
	}

	select {
	case t.slots <- struct{}{}:
	case <-r.Context().Done(): // the screen moved on
		done()
		return
	}
	data, err := makeThumb(full, side)
	<-t.slots

	if err != nil {
		log.Printf("resize %s: %v", full, err)
	}
	if data == nil {
		t.mu.Lock()
		t.original[key] = true
		t.mu.Unlock()
		done()
		sendOriginal()
		return
	}
	t.store(cached, data)
	done()
	w.Header().Set("Content-Type", "image/jpeg")
	http.ServeContent(w, r, "", fi.ModTime(), bytes.NewReader(data))
}

func (t *thumbnailer) store(path string, data []byte) {
	t.cacheMu.Lock()
	err := os.MkdirAll(t.dir, 0o755)
	if err == nil {
		err = os.WriteFile(path+".tmp", data, 0o644)
	}
	if err == nil {
		err = os.Rename(path+".tmp", path)
	}
	if err != nil {
		os.Remove(path + ".tmp")
		if !t.warned {
			log.Printf("cannot cache resized photos in %s: %v", t.dir, err)
			t.warned = true
		}
	} else {
		t.used += int64(len(data))
	}
	full := t.used > t.limit()
	t.cacheMu.Unlock()
	if full {
		t.prune()
	}
}

type cacheFile struct {
	path string
	size int64
	mod  time.Time
}

// files lists the cached copies. The caller holds cacheMu.
func (t *thumbnailer) files() (files []cacheFile, total int64) {
	entries, err := os.ReadDir(t.dir)
	if err != nil {
		return nil, 0
	}
	for _, e := range entries {
		info, err := e.Info()
		if err != nil || info.Mode()&fs.ModeType != 0 || !strings.HasSuffix(e.Name(), ".jpg") {
			continue
		}
		files = append(files, cacheFile{filepath.Join(t.dir, e.Name()), info.Size(), info.ModTime()})
		total += info.Size()
	}
	return files, total
}

// prune removes the oldest copies if the cache is over its limit, leaving a
// tenth free so this does not run again for every new photo.
func (t *thumbnailer) prune() {
	t.cacheMu.Lock()
	defer t.cacheMu.Unlock()
	files, total := t.files()
	if limit := t.limit(); total > limit {
		sort.Slice(files, func(i, j int) bool { return files[i].mod.Before(files[j].mod) })
		for _, f := range files {
			if total <= limit*9/10 {
				break
			}
			if os.Remove(f.path) == nil {
				total -= f.size
			}
		}
	}
	t.used = total
}

// clear removes every cached copy.
func (t *thumbnailer) clear() error {
	t.cacheMu.Lock()
	defer t.cacheMu.Unlock()
	files, total := t.files()
	var failed error
	for _, f := range files {
		if err := os.Remove(f.path); err != nil {
			failed = err
			continue
		}
		total -= f.size
	}
	t.used = total
	return failed
}

// registerCache adds the cache status and clear endpoints.
func registerCache(mux *http.ServeMux, t *thumbnailer, countPhotos func() int) {
	// Cheap enough to poll: how many resized photos are being made right now.
	mux.HandleFunc("/api/cache/status", func(w http.ResponseWriter, r *http.Request) {
		t.mu.Lock()
		n := len(t.inflight)
		t.mu.Unlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]int{"creating": n})
	})

	mux.HandleFunc("/api/cache", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
		case http.MethodPost: // clear
			// Requiring JSON stops other websites from doing this.
			if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); ct != "application/json" {
				http.Error(w, "expected JSON", http.StatusUnsupportedMediaType)
				return
			}
			if err := t.clear(); err != nil {
				log.Printf("clear cache: %v", err)
				http.Error(w, "could not remove every file", http.StatusInternalServerError)
				return
			}
		default:
			w.Header().Set("Allow", "GET, POST")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		t.cacheMu.Lock()
		files, total := t.files()
		t.cacheMu.Unlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]int64{"files": int64(len(files)), "bytes": total, "photos": int64(countPhotos())})
	})
}

// makeThumb returns a resized JPEG, or nil if the original should be used:
// it is already small, animated, transparent or in a form we cannot convert.
func makeThumb(path string, side int) ([]byte, error) {
	// Go has no built-in WebP reader, and GIFs may be animated.
	if ext := strings.ToLower(filepath.Ext(path)); ext == ".gif" || ext == ".webp" {
		return nil, nil
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	long := max(cfg.Width, cfg.Height)
	if long <= side || cfg.Width*cfg.Height > thumbMaxPixels {
		return nil, nil
	}
	// Rotation stored in PNG metadata is rare; leave those alone.
	if format == "png" && bytes.Contains(raw, []byte("eXIf")) {
		return nil, nil
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	if _, cmyk := img.(*image.CMYK); cmyk {
		return nil, nil
	}
	if o, ok := img.(interface{ Opaque() bool }); ok && !o.Opaque() {
		return nil, nil
	}

	// Rounding the short side down keeps tall photos tall and wide ones wide.
	dw := max(1, cfg.Width*side/long)
	dh := max(1, cfg.Height*side/long)
	small := shrink(img, dw, dh)

	var icc [][]byte
	if format == "jpeg" {
		var orientation int
		orientation, icc = jpegMetadata(raw)
		small = orient(small, orientation)
		if _, gray := img.(*image.Gray); gray {
			icc = nil // a gray profile does not fit a color JPEG
		}
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, small, &jpeg.Options{Quality: thumbQuality}); err != nil {
		return nil, err
	}
	data := out.Bytes()
	if len(icc) > 0 { // keep the color profile, right after the start marker
		withICC := append([]byte{}, data[:2]...)
		for _, segment := range icc {
			withICC = append(withICC, segment...)
		}
		data = append(withICC, data[2:]...)
	}
	return data, nil
}

// shrink scales img down to dw x dh, averaging every source pixel.
func shrink(img image.Image, dw, dh int) *image.RGBA {
	b := img.Bounds()
	sw, sh := b.Dx(), b.Dy()
	row := image.NewRGBA(image.Rect(0, 0, sw, 1))
	line := make([]uint64, dw*3) // one source row, scaled across
	sum := make([]uint64, dw*3)  // the output row being built
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	area := uint64(sw) * uint64(sh)
	y := 0

	// In units of 1/(sw*dw), source pixel i covers [i*dw, (i+1)*dw)
	// and output pixel x covers [x*sw, (x+1)*sw). Rows work the same way.
	for sy := 0; sy < sh; sy++ {
		draw.Draw(row, row.Bounds(), img, image.Pt(b.Min.X, b.Min.Y+sy), draw.Src)
		clear(line)
		x := 0
		for sx := 0; sx < sw; sx++ {
			p := row.Pix[sx*4 : sx*4+3]
			for start, end := sx*dw, (sx+1)*dw; start < end; {
				n := min(end, (x+1)*sw) - start
				for c := 0; c < 3; c++ {
					line[x*3+c] += uint64(p[c]) * uint64(n)
				}
				if start += n; start == (x+1)*sw {
					x++
				}
			}
		}
		for start, end := sy*dh, (sy+1)*dh; start < end; {
			n := min(end, (y+1)*sh) - start
			for i, v := range line {
				sum[i] += v * uint64(n)
			}
			if start += n; start == (y+1)*sh {
				out := dst.Pix[y*dst.Stride:]
				for i := 0; i < dw; i++ {
					for c := 0; c < 3; c++ {
						out[i*4+c] = uint8((sum[i*3+c] + area/2) / area)
					}
					out[i*4+3] = 255
				}
				clear(sum)
				y++
			}
		}
	}
	return dst
}

// orient applies an EXIF orientation (1 to 8), since the copy carries no EXIF.
func orient(src *image.RGBA, o int) *image.RGBA {
	if o < 2 || o > 8 {
		return src
	}
	w, h := src.Rect.Dx(), src.Rect.Dy()
	dw, dh := w, h
	if o >= 5 {
		dw, dh = h, w
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var dx, dy int
			switch o {
			case 2:
				dx, dy = w-1-x, y
			case 3:
				dx, dy = w-1-x, h-1-y
			case 4:
				dx, dy = x, h-1-y
			case 5:
				dx, dy = y, x
			case 6:
				dx, dy = h-1-y, x
			case 7:
				dx, dy = h-1-y, w-1-x
			case 8:
				dx, dy = y, w-1-x
			}
			copy(dst.Pix[dy*dst.Stride+dx*4:][:4], src.Pix[y*src.Stride+x*4:][:4])
		}
	}
	return dst
}

// jpegMetadata reads the EXIF orientation and the color profile segments.
func jpegMetadata(b []byte) (orientation int, icc [][]byte) {
	orientation = 1
	for i := 2; i+4 <= len(b) && b[i] == 0xFF; {
		marker := b[i+1]
		if marker == 0xFF { // padding
			i++
			continue
		}
		if marker == 0xDA { // picture data starts
			break
		}
		n := int(binary.BigEndian.Uint16(b[i+2:]))
		if n < 2 || i+2+n > len(b) {
			break
		}
		body := b[i+4 : i+2+n]
		switch {
		case marker == 0xE1 && bytes.HasPrefix(body, []byte("Exif\x00\x00")):
			if o := exifOrientation(body[6:]); o != 0 {
				orientation = o
			}
		case marker == 0xE2 && bytes.HasPrefix(body, []byte("ICC_PROFILE\x00")):
			icc = append(icc, b[i:i+2+n])
		}
		i += 2 + n
	}
	return orientation, icc
}

func exifOrientation(t []byte) int {
	if len(t) < 8 {
		return 0
	}
	var order binary.ByteOrder = binary.BigEndian
	if string(t[:2]) == "II" {
		order = binary.LittleEndian
	}
	ifd := int(order.Uint32(t[4:]))
	if ifd < 8 || ifd+2 > len(t) {
		return 0
	}
	for i := 0; i < int(order.Uint16(t[ifd:])); i++ {
		e := ifd + 2 + i*12
		if e+12 > len(t) {
			return 0
		}
		if order.Uint16(t[e:]) == 0x0112 {
			return int(order.Uint16(t[e+8:]))
		}
	}
	return 0
}
