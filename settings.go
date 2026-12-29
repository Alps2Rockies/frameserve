package main

import (
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"math"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
)

// Settings are the slideshow options editable on /admin.
type Settings struct {
	Count      int     `json:"count"` // columns
	Rows       int     `json:"rows"`
	Duration   float64 `json:"duration"`        // change animation in seconds ("Image Transition Time")
	Changes    int     `json:"changes"`         // photos replaced at once, 0 = all
	Border     int     `json:"border"`          // pixels between photos
	OuterWidth int     `json:"outerwidth"`      // pixels around the screen edge, 0 = off
	Outer      *bool   `json:"outer,omitempty"` // older setting; false now means OuterWidth 0
	Seconds    float64 `json:"seconds"`
	Shuffle    bool    `json:"shuffle"`
	Single     *bool   `json:"single,omitempty"` // older setting; false now means Changes 0
	Order      string  `json:"order"`
	Transition string  `json:"transition"`
	Background string  `json:"background"`
	Theme      string  `json:"theme"` // day, night or auto
	KenBurns   string  `json:"kenburns"`
	Fit        string  `json:"fit"`
	Refresh    int     `json:"refresh"`
	Resize     string  `json:"resize"`            // off, compressed or 400 (200 and ultra are earlier choices, now 400)
	CacheMB    int     `json:"cachemb"`           // most disk space for resized copies
	ThumbAt    *int    `json:"thumbat,omitempty"` // older setting; 0 now means Resize "off"
	HUD        bool    `json:"hud"`
	Awake      bool    `json:"awake"`
	Fullscreen bool    `json:"fullscreen"`
	TwoFrames  bool    `json:"twoframes"` // whether a photo may take two frames
}

// Environment variables still work, as the starting values before anything is saved.
func defaultSettings() Settings {
	s := Settings{
		Count:      envInt("IMAGES_PER_SLIDE", 2, 1, maxSide),
		Rows:       1,
		Duration:   0.9,
		Changes:    1,
		Border:     8,
		Seconds:    min(float64(envInt("SLIDE_SECONDS", 5, 1, 3600)), maxSeconds),
		Shuffle:    envBool("SHUFFLE", true),
		Order:      "mtime_desc",
		Transition: strings.ToLower(getenv("TRANSITION", "random")),
		Background: strings.ToLower(getenv("BACKGROUND", "black")),
		KenBurns:   strings.ToLower(getenv("KEN_BURNS", "medium")),
		Fit:        "contain",
		Theme:      "auto",
		Refresh:    60,
		Resize:     "compressed",
		CacheMB:    4096,
		Awake:      true,
		Fullscreen: true,
		TwoFrames:  true,
	}
	if !envBool("ONE_AT_A_TIME", true) {
		s.Changes = 0
	}
	switch s.KenBurns {
	case "true", "1", "yes", "on":
		s.KenBurns = "medium"
	case "false", "0", "no":
		s.KenBurns = "off"
	}
	if !slices.Contains(transitions, s.Transition) {
		s.Transition = "random"
	}
	if !slices.Contains(backgrounds, s.Background) {
		s.Background = "black"
	}
	if !slices.Contains(kenBurnsLevels, s.KenBurns) {
		s.KenBurns = "medium"
	}
	return s
}

var (
	transitions    = []string{"random", "standard", "fade-zoom", "zoom", "slide", "wipe", "fade", "color-reveal", "none"}
	backgrounds    = []string{"blur", "black", "offblack", "darkgrey", "grey", "lightgrey", "white"}
	themes         = []string{"auto", "day", "night"}
	kenBurnsLevels = []string{"off", "subtle", "medium", "strong", "extreme"}
	fits           = []string{"contain", "cover"}
	orders         = []string{"mtime_desc", "mtime_asc", "name_asc", "name_desc"}
	resizeModes    = []string{"off", "compressed", "400", "200", "ultra"}
)

// Limits of the sliders.
const (
	maxSide     = 22 // photos across or down
	maxShort    = 12 // ...but only one direction may exceed this
	minCacheMB  = 50
	maxCacheMB  = 100000
	minSeconds  = 0.1
	maxSeconds  = 5
	maxDuration = 5
	maxChanges  = 30
	maxBorder   = 20 // pixels, between photos and around the screen
)

// tenth rounds to one decimal place and keeps the result in range.
func tenth(v, lo, hi float64) float64 {
	return max(lo, min(math.Round(v*10)/10, hi))
}

// allowedChanges keeps a saved count in range: 0 (All) to maxChanges.
func allowedChanges(n int) int {
	return max(0, min(n, maxChanges))
}

func (s Settings) validate() error {
	switch {
	case s.Count < 1 || s.Count > maxSide:
		return errors.New("horizontal photos must be 1 to 22")
	case s.Rows < 1 || s.Rows > maxSide:
		return errors.New("vertical photos must be 1 to 22")
	case s.Count > maxShort && s.Rows > maxShort:
		return errors.New("the largest grid is 22 by 12 or 12 by 22")
	case s.CacheMB < minCacheMB || s.CacheMB > maxCacheMB:
		return errors.New("cache size must be 50 to 100000 MB")
	case s.Duration < 0 || s.Duration > maxDuration:
		return errors.New("image transition time must be 0 to 5 seconds")
	case s.Seconds < minSeconds || s.Seconds > maxSeconds:
		return errors.New("image rotate time must be 0.1 to 5 seconds")
	case s.Refresh < 5 || s.Refresh > 3600:
		return errors.New("folder re-scan must be 5 to 3600 seconds")
	case s.Changes < 0 || s.Changes > maxChanges:
		return errors.New("photos changed at once must be All (0) to 30")
	case s.OuterWidth < 0 || s.OuterWidth > maxBorder:
		return errors.New("outside border width must be 0 to 20")
	case s.Border < 0 || s.Border > maxBorder:
		return errors.New("border width must be 0 to 20")
	case !slices.Contains(transitions, s.Transition),
		!slices.Contains(backgrounds, s.Background),
		!slices.Contains(themes, s.Theme),
		!slices.Contains(kenBurnsLevels, s.KenBurns),
		!slices.Contains(fits, s.Fit),
		!slices.Contains(orders, s.Order),
		!slices.Contains(resizeModes, s.Resize):
		return errors.New("unknown option value")
	}
	return nil
}

type store struct {
	mu   sync.Mutex
	path string
	cur  Settings

	saved func() // called after settings are saved, if set
}

func newStore(dir string) *store {
	st := &store{path: filepath.Join(dir, "settings.json"), cur: defaultSettings()}
	b, err := os.ReadFile(st.path)
	if errors.Is(err, fs.ErrNotExist) {
		return st
	}
	saved := st.cur
	if err == nil {
		err = json.Unmarshal(b, &saved)
	}
	if err == nil {
		// Earlier versions allowed other timing; keep the other settings.
		if saved.Seconds > 0 {
			saved.Seconds = tenth(saved.Seconds, minSeconds, maxSeconds)
		}
		if saved.Duration >= 0 {
			saved.Duration = tenth(saved.Duration, 0, maxDuration)
		}
		if saved.ThumbAt != nil && *saved.ThumbAt == 0 {
			saved.Resize = "off"
		}
		saved.ThumbAt = nil
		if saved.Outer != nil && !*saved.Outer {
			saved.OuterWidth = 0
		}
		saved.Outer = nil
		// Earlier versions allowed wider borders.
		saved.Border, saved.OuterWidth = min(saved.Border, maxBorder), min(saved.OuterWidth, maxBorder)
		if saved.Transition == "slide-right" || saved.Transition == "slide-up" {
			saved.Transition = "slide"
		}
		// Earlier versions allowed larger grids.
		saved.Count, saved.Rows = min(saved.Count, maxSide), min(saved.Rows, maxSide)
		if saved.Count > maxShort && saved.Rows > maxShort {
			saved.Rows = maxShort
		}
		if saved.Single != nil && !*saved.Single {
			saved.Changes = 0
		}
		saved.Single = nil
		// Earlier versions allowed other numbers; keep the other settings.
		saved.Changes = allowedChanges(saved.Changes)
		err = saved.validate()
	}
	if err != nil {
		log.Printf("ignoring saved settings %s: %v", st.path, err)
		return st
	}
	st.cur = saved
	return st
}

func (st *store) get() Settings {
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.cur
}

func (st *store) save(s Settings) error {
	st.mu.Lock()
	defer st.mu.Unlock()
	b, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	tmp := st.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, st.path); err != nil {
		return err
	}
	st.cur = s
	return nil
}

func registerSettings(mux *http.ServeMux, st *store) {
	mux.HandleFunc("/api/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(st.get())
	})

	mux.HandleFunc("/admin", func(w http.ResponseWriter, r *http.Request) {
		serveEmbeddedFile(w, r, "static/admin.html", "text/html; charset=utf-8")
	})

	mux.HandleFunc("/api/settings", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		// Requiring JSON stops other websites from submitting this form.
		if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); ct != "application/json" {
			http.Error(w, "expected JSON", http.StatusUnsupportedMediaType)
			return
		}
		s := st.get()
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&s); err != nil {
			http.Error(w, "invalid settings", http.StatusBadRequest)
			return
		}
		s.Single, s.ThumbAt, s.Outer = nil, nil, nil
		if err := s.validate(); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := st.save(s); err != nil {
			log.Printf("save settings: %v", err)
			http.Error(w, "could not save: the /config folder is missing or not writable", http.StatusInternalServerError)
			return
		}
		if st.saved != nil {
			st.saved()
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
