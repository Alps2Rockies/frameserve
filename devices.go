package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

// Each screen that opens the slideshow is a device with its own settings,
// kept in /config/devices.json. Only the choices are stored; the screen
// limits and applies them itself.

const (
	maxDevices    = 100
	maxDeviceName = 40
)

var deviceKeys = []string{"grid", "shape", "twoframes", "count", "rows", "pace", "changes", "stay", "seconds", "duration", "kenburns", "bg", "fit",
	"transition", "order", "shuffle", "refresh", "resize", "border", "outerwidth",
	"hud", "awake", "fullscreen", "theme"}

type device struct {
	Name     string            `json:"name"`
	Settings map[string]string `json:"settings"`
	LastSeen int64             `json:"lastseen"`
	Screen   string            `json:"screen,omitempty"` // window size, such as 1920x1080
}

type deviceStore struct {
	mu      sync.Mutex
	path    string
	devices map[string]*device // by id
}

type deviceReply struct {
	ID       string            `json:"id"`
	Name     string            `json:"name"`
	Settings map[string]string `json:"settings"`
	Screen   string            `json:"screen,omitempty"`
}

func newDeviceStore(dir string) *deviceStore {
	ds := &deviceStore{path: filepath.Join(dir, "devices.json"), devices: map[string]*device{}}
	b, err := os.ReadFile(ds.path)
	if errors.Is(err, fs.ErrNotExist) {
		return ds
	}
	if err == nil {
		err = json.Unmarshal(b, &ds.devices)
	}
	if err != nil {
		// Keep the unreadable file for the owner rather than writing over it.
		log.Printf("ignoring saved devices %s: %v", ds.path, err)
		_ = os.Rename(ds.path, ds.path+".bad")
		ds.devices = map[string]*device{}
	}
	for id, d := range ds.devices {
		if d == nil {
			delete(ds.devices, id)
		} else if d.Settings == nil {
			d.Settings = map[string]string{}
		} else {
			dropOuter(d.Settings)
		}
	}
	return ds
}

// write saves the devices. The caller holds mu.
func (ds *deviceStore) write() error {
	b, err := json.MarshalIndent(ds.devices, "", "  ")
	if err == nil {
		err = os.WriteFile(ds.path+".tmp", b, 0o644)
	}
	if err == nil {
		err = os.Rename(ds.path+".tmp", ds.path)
	}
	if err != nil {
		log.Printf("save devices: %v", err)
		return errors.New("could not save: the /config folder is missing or not writable")
	}
	return nil
}

func cleanName(name string) string {
	name = strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, name))
	if r := []rune(name); len(r) > maxDeviceName {
		name = strings.TrimSpace(string(r[:maxDeviceName]))
	}
	return name
}

func (ds *deviceStore) findName(name string) string {
	for id, d := range ds.devices {
		if strings.EqualFold(d.Name, name) {
			return id
		}
	}
	return ""
}

// dropOuter replaces the older outside border on/off choice: a width of 0 is off.
func dropOuter(settings map[string]string) {
	outer, ok := settings["outer"]
	if !ok {
		return
	}
	delete(settings, "outer")
	if outer != "true" && outer != "1" {
		settings["outerwidth"] = "0"
	} else if settings["outerwidth"] == "" {
		settings["outerwidth"] = "20" // the width it used to start with
	}
}

// merge copies the recognised settings into d.
func (d *device) merge(settings map[string]string) {
	dropOuter(settings)
	for k, v := range settings {
		if slices.Contains(deviceKeys, k) && len(v) <= 32 {
			d.Settings[k] = v
		}
	}
	if d.Settings["grid"] != "" { // replaces photos across and down
		delete(d.Settings, "count")
		delete(d.Settings, "rows")
	}
	if d.Settings["pace"] != "" { // replaces the older timing choices
		for _, k := range []string{"changes", "stay", "seconds", "duration"} {
			delete(d.Settings, k)
		}
	}
}

var screenSize = regexp.MustCompile(`^[1-9][0-9]{0,4}x[1-9][0-9]{0,4}$`)

func (d *device) reply(id string) deviceReply {
	return deviceReply{ID: id, Name: d.Name, Settings: d.Settings, Screen: d.Screen}
}

// seen notes that the screen is in use and its size, saving at most once an
// hour unless the size changed.
func (ds *deviceStore) seen(d *device, screen string) {
	now := time.Now().Unix()
	resized := screen != d.Screen && screenSize.MatchString(screen)
	if resized {
		d.Screen = screen
	}
	if resized || now-d.LastSeen > 3600 {
		d.LastSeen = now
		_ = ds.write()
	}
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

type deviceRequest struct {
	ID       string            `json:"id"`
	Name     string            `json:"name"`
	Settings map[string]string `json:"settings"`
	Reset    bool              `json:"reset"`
	Screen   string            `json:"screen"`
}

func readDeviceRequest(w http.ResponseWriter, r *http.Request) (req deviceRequest, ok bool) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return req, false
	}
	// Requiring JSON stops other websites from doing this.
	if ct, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); ct != "application/json" {
		http.Error(w, "expected JSON", http.StatusUnsupportedMediaType)
		return req, false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return req, false
	}
	return req, true
}

func sendJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

func registerDevices(mux *http.ServeMux, ds *deviceStore) {
	mux.HandleFunc("/api/devices", func(w http.ResponseWriter, r *http.Request) {
		type entry struct {
			ID       string `json:"id"`
			Name     string `json:"name"`
			LastSeen int64  `json:"lastseen"`
		}
		ds.mu.Lock()
		list := []entry{}
		for id, d := range ds.devices {
			list = append(list, entry{id, d.Name, d.LastSeen})
		}
		ds.mu.Unlock()
		sort.Slice(list, func(i, j int) bool { return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name) })
		sendJSON(w, list)
	})

	// A slideshow announcing itself: found by name (?device=), else by id.
	mux.HandleFunc("/api/device/register", func(w http.ResponseWriter, r *http.Request) {
		req, ok := readDeviceRequest(w, r)
		if !ok {
			return
		}
		ds.mu.Lock()
		defer ds.mu.Unlock()
		name := cleanName(req.Name)
		id := req.ID
		if name != "" {
			id = ds.findName(name)
		}
		d := ds.devices[id]
		if d != nil {
			ds.seen(d, req.Screen)
			sendJSON(w, d.reply(id))
			return
		}
		if len(ds.devices) >= maxDevices {
			http.Error(w, "too many devices; delete some on the settings page", http.StatusConflict)
			return
		}
		for name == "" || ds.findName(name) != "" {
			name = "Screen " + strings.ToUpper(randomHex(2))
		}
		id = randomHex(8)
		d = &device{Name: name, Settings: map[string]string{}, LastSeen: time.Now().Unix()}
		d.merge(req.Settings) // choices made before devices existed
		if screenSize.MatchString(req.Screen) {
			d.Screen = req.Screen
		}
		ds.devices[id] = d
		_ = ds.write()
		sendJSON(w, d.reply(id))
	})

	// Read (GET), change (POST) or delete (DELETE) one device.
	mux.HandleFunc("/api/device", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodDelete:
			ds.mu.Lock()
			defer ds.mu.Unlock()
			id := r.URL.Query().Get("id")
			d := ds.devices[id]
			if d == nil {
				http.Error(w, "no such device", http.StatusNotFound)
				return
			}
			if r.Method == http.MethodGet {
				if r.URL.Query().Get("seen") == "1" {
					ds.seen(d, r.URL.Query().Get("screen"))
				}
				sendJSON(w, d.reply(id))
				return
			}
			delete(ds.devices, id)
			if err := ds.write(); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		default:
			req, ok := readDeviceRequest(w, r)
			if !ok {
				return
			}
			ds.mu.Lock()
			defer ds.mu.Unlock()
			d := ds.devices[req.ID]
			if d == nil {
				http.Error(w, "no such device", http.StatusNotFound)
				return
			}
			if name := cleanName(req.Name); name != "" {
				if other := ds.findName(name); other != "" && other != req.ID {
					http.Error(w, "another device already has that name", http.StatusConflict)
					return
				}
				d.Name = name
			}
			if req.Reset {
				d.Settings = map[string]string{}
			}
			d.merge(req.Settings)
			if err := ds.write(); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			sendJSON(w, d.reply(req.ID))
		}
	})
}
