(() => {
  const slideA = document.getElementById("slideA");
  const slideB = document.getElementById("slideB");
  const hud = document.getElementById("hud");
  const statusEl = document.getElementById("status");

  // Each screen keeps its own settings, changed in the on-screen menu or on
  // /admin. /api/config supplies the starting values, and URL options override both:
  // grid (size), shape (of the frames), twoframes, changes, stay (seconds each photo stays), duration (of the animation), border, outerwidth, shuffle, single, order, transition, bg, kenburns, fit,
  // refresh, hud, awake, fullscreen, resize, theme. count (across) and rows (down) set an exact grid,
  // and seconds an exact time between changes.

  // Each effect animates the incoming slide over the outgoing one.
  const EFFECTS = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    slide: [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }],
    "slide-right": [{ transform: "translateX(-100%)" }, { transform: "translateX(0)" }],
    "slide-up": [{ transform: "translateY(100%)" }, { transform: "translateY(0)" }],
    zoom: [{ opacity: 0, transform: "scale(1.25)" }, { opacity: 1, transform: "scale(1)" }],
    wipe: [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
  };
  const from = (start, end) => [start, end];
  const clip = (start, end) => from({ clipPath: start }, { clipPath: end });
  const move = (start, end = "none") => from({ transform: start }, { transform: end });
  const appear = (start, extra = {}) => from({ opacity: 0, transform: start, ...extra }, { opacity: 1, transform: "none", ...(extra.filter ? { filter: "none" } : {}) });
  Object.assign(EFFECTS, {
    "slide-down": move("translateY(-100%)"),
    "slide-corner": move("translate(-100%, -100%)"),
    "slide-corner-up": move("translate(100%, 100%)"),
    "zoom-out": appear("scale(0.4)"),
    "wipe-left": clip("inset(0 0 0 100%)", "inset(0 0 0 0)"),
    "wipe-up": clip("inset(100% 0 0 0)", "inset(0 0 0 0)"),
    "wipe-down": clip("inset(0 0 100% 0)", "inset(0 0 0 0)"),
    "split-wide": clip("inset(0 50% 0 50%)", "inset(0 0 0 0)"),
    "split-tall": clip("inset(50% 0 50% 0)", "inset(0 0 0 0)"),
    circle: clip("circle(0% at 50% 50%)", "circle(75% at 50% 50%)"),
    diamond: clip("polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)", "polygon(50% -50%, 150% 50%, 50% 150%, -50% 50%)"),
    "flip-sideways": appear("perspective(900px) rotateY(90deg)"),
    "flip-over": appear("perspective(900px) rotateX(90deg)"),
    spin: appear("rotate(-180deg) scale(0.3)"),
    swing: appear("rotate(15deg) scale(1.1)"),
    grow: appear("scale(0.1)"),
    "blur-in": appear("none", { filter: "blur(24px)" }),
  });
  // The effects above are "Random Standard". These were added later.
  const STANDARD = Object.keys(EFFECTS);
  const at = (offset, frame) => ({ ...frame, offset });
  const hinge = (start, transformOrigin) => from(
    { opacity: 0, transform: start, transformOrigin },
    { opacity: 1, transform: "perspective(900px) rotate(0deg)", transformOrigin });
  // Six horizontal strips that open downwards, drawn as one shape.
  const blinds = (open) => `polygon(${[0, 1, 2, 3, 4, 5].map((i) => {
    const top = (i * 100) / 6;
    const bottom = top + (open ? 100 / 6 + 0.2 : 0); // a little overlap hides seams
    return `0% ${top}%, 100% ${top}%, 100% ${bottom}%, 0% ${bottom}%`;
  }).join(", ")})`;
  Object.assign(EFFECTS, {
    "bounce-in": [{ opacity: 0, transform: "scale(0.3)" }, at(0.6, { opacity: 1, transform: "scale(1.08)" }),
      at(0.8, { transform: "scale(0.96)" }), { opacity: 1, transform: "scale(1)" }],
    "drop-in": [{ transform: "translateY(-100%)" }, at(0.65, { transform: "translateY(0)" }),
      at(0.82, { transform: "translateY(-7%)" }), { transform: "translateY(0)" }],
    "door-swing": hinge("perspective(900px) rotateY(-90deg)", "0% 50%"),
    "page-turn": hinge("perspective(900px) rotateY(75deg) rotate(20deg)", "100% 100%"),
    "diagonal-wipe": clip("polygon(0% 0%, 0% 0%, 0% 0%)", "polygon(0% 0%, 200% 0%, 0% 200%)"),
    "iris-corner": clip("circle(0% at 0% 0%)", "circle(150% at 0% 0%)"),
    flash: [{ opacity: 0, filter: "brightness(6)" }, at(0.3, { opacity: 1, filter: "brightness(4)" }),
      { opacity: 1, filter: "brightness(1)" }],
    "color-reveal": [{ opacity: 0, filter: "grayscale(1)" }, at(0.35, { opacity: 1, filter: "grayscale(1)" }),
      { opacity: 1, filter: "grayscale(0)" }],
    twirl: appear("rotate(-90deg) scale(0.6)"),
    blinds: clip(blinds(false), blinds(true)),
  });

  // What each choice on the settings page draws from.
  const ZOOMS = ["zoom", "zoom-out", "grow", "blur-in"];
  const GROUPS = {
    random: Object.keys(EFFECTS), // "Random All"
    standard: STANDARD,
    "fade-zoom": ["fade", ...ZOOMS],
    zoom: ZOOMS,
    slide: ["slide", "slide-right", "slide-up", "slide-down", "slide-corner", "slide-corner-up"],
    wipe: ["wipe", "wipe-left", "wipe-up", "wipe-down", "split-wide", "split-tall", "circle", "diamond"],
    fade: ["fade"],
    "color-reveal": ["color-reveal"],
  };
  // Single choices from earlier versions that are now part of a group.
  const OLD_CHOICES = { "slide-right": "slide", "slide-up": "slide" };
  let lastEffect = "";

  const params = new URLSearchParams(location.search);

  // Defaults come from the server (/api/config); URL params override them.
  // This device's choices, made in the on-screen menu or on /admin.
  const SETTING_KEYS = ["grid", "shape", "twoframes", "count", "rows", "changes", "stay", "seconds", "duration", "kenburns", "bg", "fit",
    "transition", "order", "shuffle", "refresh", "resize", "border", "outer", "outerwidth",
    "hud", "awake", "fullscreen", "theme"];
  let device = { id: "", settings: {} };
  let deviceText = "";
  let saves = 0;                     // lets a slow poll notice it is out of date
  let saving = Promise.resolve();    // changes are sent one at a time
  const KEN_BURNS_MAX_PHOTOS = 20; // larger grids turn Ken Burns off, to stay smooth
  const RESIZE_SIZES = { off: 0, compressed: 800, ultra: 400 }; // longest side in pixels
  const COLORS = { black: "#000", white: "#fff", darkgrey: "#333", grey: "#808080", lightgrey: "#ccc", offblack: "#222" };
  let changesAtOnce = 1;
  const fullscreenButton = document.getElementById("menuFullscreen");
  const stage = document.getElementById("stage");
  const menu = document.getElementById("menu");
  const sliders = [...menu.querySelectorAll('input[type="range"]')];

  const twoFrames = document.getElementById("menuTwoFrames");
  const slider = (key) => sliders.find(s => s.dataset.key === key);
  const screenSize = () => ({ w: window.innerWidth, h: window.innerHeight });

  // The grid the two sliders stand for, or the exact one a link asks for.
  function shownGrid() {
    return exactGrid || Grid.layout(slider("grid").value, slider("shape").value, screenSize());
  }

  // What the timing sliders say, for the grid and values they show now.
  function timingText(key) {
    const grid = shownGrid();
    const frames = grid.count * grid.rows;
    const stayed = Timing.STEPS[slider("stay").value];
    const changed = Number(slider("changes").value);
    if (key === "stay") return Timing.stayText(stayed, frames, changed);
    if (key === "changes") return Timing.changesText(stayed, frames, changed);
    return Timing.animationText(Number(slider("duration").value), fixedSeconds || Timing.between(stayed, frames, changed));
  }

  function setOff(input, off) {
    input.disabled = off;
    input.parentElement.classList.toggle("off", off);
  }

  // What a menu control saves. Some sliders stand for named choices.
  function choice(input) {
    if (input.type === "checkbox") return String(input.checked);
    if (input.dataset.key === "shape") return Grid.shapeValue(input.value);
    if (input.dataset.key === "stay") return String(Timing.STEPS[input.value]);
    if (input.dataset.key === "kenburns") return KEN_BURNS[input.value];
    return input.value;
  }

  function showSlider(input) {
    const value = Number(input.value);
    const key = input.dataset.key;
    let text = String(value);
    if (key === "grid") {
      text = Grid.images(shownGrid(), Grid.doubling(shownGrid(), Number(slider("shape").value), screenSize(), twoFrames.checked));
    } else if (key === "shape") text = Grid.shapeName(value);
    else if (key === "kenburns") text = kenBurnsName(value);
    else if (key === "stay" || key === "changes" || key === "duration") text = timingText(key);
    else if (key === "border") text = `${value} px`;
    input.parentElement.querySelector("output").textContent = text;
    // One image fills the screen, so its frame has no shape to choose.
    if (key === "grid") setOff(slider("shape"), value === 1);
  }
  const menuButton = document.getElementById("menuButton");
  // Changes only the look, so the slideshow carries on without restarting.
  const themePicker = Theme.picker(document.getElementById("menuTheme"), (theme) => {
    params.delete("theme");
    Theme.set(theme);
    saveDevice({ theme });
  });

  let rows, total, durationMs;
  let stay = 10;         // seconds each photo stays up
  let animation = 0.9;   // seconds a change takes, if there is time for it
  let fixedSeconds = 0;  // time between changes asked for by the address
  let direction = "";    // which way a photo may take two frames: across, down or neither
  let exactGrid = null; // { count, rows } from the address, which no slider changes
  let seconds = 5;       // time between changes, worked out from the above
  let shuffle, count, single, kenBurns, transition, background;
  let fit, order, refreshSeconds, showHud, keepAwake, wantFullscreen;
  let resizeTo = 800;  // longest side of the photos loaded, 0 = originals
  let serverConfig = {};
  let configText = "";
  let refreshTimer = null;
  let shown = [];      // photos currently on screen
  let fresh = true;    // draw every photo again: the settings changed

  function deviceValue(name) {
    return Object.hasOwn(device.settings, name) ? device.settings[name] : null;
  }

  // What matters here: the screen size this device reported does not.
  const textOf = ({ id, name, settings }) => JSON.stringify([id, name, settings]);
  const screenText = () => `${window.innerWidth}x${window.innerHeight}`;

  function useDevice(reply) {
    device = reply;
    deviceText = textOf(reply);
  }

  // Announces this screen to the server and fetches its settings.
  async function joinDevice() {
    // Choices an earlier version kept in this browser move to the server.
    const old = {};
    try {
      for (const key of SETTING_KEYS) {
        const value = localStorage.getItem(`frameserve.${key}`);
        if (value !== null) old[key] = value;
      }
    } catch {
      // storage blocked: there is nothing to move
    }
    try {
      useDevice(await Devices.register({ id: Devices.myId(), name: params.get("device") || "", settings: old, screen: screenText() }));
      Devices.setMyId(device.id);
      for (const key of Object.keys(old)) localStorage.removeItem(`frameserve.${key}`);
    } catch (err) {
      console.warn("Could not register this device:", err);
      device.settings = old;
    }
  }

  // Earlier versions saved photos across and down, and the time between changes.
  // Keep the closest grid, and how long photos stayed up.
  function convertOld() {
    const changes = {};
    const { grid, shape, old } = Grid.chosen(device.settings, serverConfig, screenSize());
    if (old) Object.assign(changes, { grid: String(grid), shape: Grid.shapeValue(shape) });
    const { count, rows } = Grid.layout(grid, shape, screenSize());
    const timing = Timing.chosen(device.settings, serverConfig, count * rows);
    if (timing.old) changes.stay = String(timing.stay);
    if (!old && !timing.old) return;
    saveDevice(changes);
    for (const key of ["count", "rows", "seconds"]) delete device.settings[key];
  }

  // Picks up changes made to this device on the settings page.
  async function fetchDevice() {
    if (!device.id) return false;
    const before = saves;
    let reply;
    try {
      reply = await Devices.get(device.id, screenText());
    } catch (err) {
      if (err.status !== 404) return false;
      // Deleted: carry on with the defaults. It is added again on reload.
      useDevice({ id: "", settings: {} });
      return true;
    }
    if (saves !== before || textOf(reply) === deviceText) return false;
    useDevice(reply);
    return true;
  }

  // changes: settings to set, or null to go back to the defaults.
  function saveDevice(changes) {
    saves++;
    if (changes) Object.assign(device.settings, changes);
    else device.settings = {};
    const { id } = device;
    if (!id) return saving;
    saving = saving.then(async () => {
      try {
        const reply = await Devices.change(changes ? { id, settings: changes } : { id, reset: true });
        deviceText = textOf(reply);
      } catch (err) {
        console.warn("Could not save this device's settings:", err);
      }
      saves++;
    });
    return saving;
  }

  // Photos that take two frames leave fewer on screen, so this follows the real number.
  function setPace(onScreen) {
    seconds = fixedSeconds || Timing.between(stay, onScreen, single ? changesAtOnce : 0);
    durationMs = Timing.animation(animation, seconds) * 1000;
  }

  function applyConfig() {
    const cfg = serverConfig;
    const own = (name) => params.get(name) ?? deviceValue(name);
    const pick = (name) => own(name) ?? cfg[name];
    const bool = (name, def) => truthy(own(name), cfg[name] ?? def);
    const every = parseFloat(params.get("seconds"));
    fixedSeconds = every > 0 ? Math.max(0.1, Math.min(300, every)) : 0;
    const wantedGrid = Grid.chosen({ ...device.settings, ...Object.fromEntries(
      ["grid", "shape"].filter(k => params.has(k)).map(k => [k, params.get(k)])) }, cfg, screenSize());
    exactGrid = null;
    if (!truthy(params.get("pair"), true)) exactGrid = { count: 1, rows: 1 };
    else if (params.has("count") || params.has("rows")) {
      exactGrid = { count: clampInt(params.get("count"), 1, 1, Grid.MAX), rows: clampInt(params.get("rows"), 1, 1, Grid.MAX) };
      if (exactGrid.count > Grid.SHORT) exactGrid.rows = Math.min(exactGrid.rows, Grid.SHORT);
    }
    if (exactGrid) Object.assign(wantedGrid, Grid.closest(exactGrid.count, exactGrid.rows, screenSize()));
    ({ count, rows } = exactGrid || Grid.layout(wantedGrid.grid, wantedGrid.shape, screenSize()));
    total = count * rows;
    twoFrames.checked = bool("twoframes", true);
    direction = Grid.doubling({ count, rows }, wantedGrid.shape, screenSize(), twoFrames.checked);
    const size = pick("resize") in RESIZE_SIZES ? pick("resize") : "compressed";
    resizeTo = RESIZE_SIZES[size];
    document.getElementById("menuResize").value = size;
    const wanted = parseFloat(params.get("duration") ?? deviceValue("duration") ?? cfg.duration);
    animation = Number.isFinite(wanted) ? Math.max(0, Math.min(5, wanted)) : 0.9;
    shuffle = bool("shuffle", true);
    // 0 (or "all") changes the whole screen.
    const chosen = params.get("changes") ?? (truthy(params.get("single"), true) ? deviceValue("changes") ?? cfg.changes : 0);
    let n = chosen === "all" ? 0 : clampInt(chosen, 1, 0, 30);
    n = Math.min(n, total); // never more than the frames on screen
    single = n > 0;
    changesAtOnce = Math.max(1, n);
    stay = Timing.chosen(params.has("stay") ? { stay: params.get("stay") } : device.settings, cfg, total).stay;
    if (fixedSeconds) stay = Timing.STEPS[Timing.step(fixedSeconds * total / (n || total))]; // what the slider shows
    setPace(total);
    kenBurns = kenBurnsLevel(params.get("kenburns") ?? deviceValue("kenburns") ?? cfg.kenburns);
    const tooMany = total > KEN_BURNS_MAX_PHOTOS;
    if (tooMany) kenBurns = "off"; // the saved choice returns with a smaller grid
    transition = validTransition(pick("transition"));
    background = String(params.get("bg") ?? deviceValue("bg") ?? cfg.background ?? "black").toLowerCase();
    fit = String(params.get("fit") ?? deviceValue("fit") ?? cfg.fit ?? "contain").toLowerCase();
    order = pick("order") || "mtime_desc";
    refreshSeconds = clampInt(pick("refresh"), 60, 5, 3600);
    showHud = bool("hud", false);
    keepAwake = bool("awake", true);
    wantFullscreen = bool("fullscreen", true);

    // Show the chosen values; the transition may be capped by the change time.
    const border = clampInt(pick("border"), 8, 0, 20);
    const values = { border, kenburns: KEN_BURNS.indexOf(kenBurns), changes: single ? changesAtOnce : 0, stay: Timing.step(stay), duration: animation };
    slider("shape").value = wantedGrid.shape;
    slider("grid").max = Grid.layout(1, wantedGrid.shape, screenSize()).max;
    slider("grid").value = wantedGrid.grid;
    for (const input of sliders) {
      if (input.dataset.key in values) input.value = values[input.dataset.key];
    }
    sliders.forEach(showSlider);

    const theme = ["day", "night"].includes(pick("theme")) ? pick("theme") : "auto";
    Theme.set(theme);
    themePicker.show(theme);
    const kenBurnsMenu = slider("kenburns");
    setOff(kenBurnsMenu, tooMany);
    kenBurnsMenu.title = tooMany ? `Off with more than ${KEN_BURNS_MAX_PHOTOS} photos on screen` : "";
    if (background !== "blur" && !COLORS[background]) background = "black";
    const swatches = document.getElementById("menuBackground");
    const swatch = swatches.querySelector(`[value="${background}"]`);
    swatch.checked = true;
    swatches.querySelector(".swatch-name").textContent = swatch.title;
    stage.style.setProperty("--bg", COLORS[background] || "#000");
    stage.style.setProperty("--frame", COLORS[background] || "#000");
    stage.style.setProperty("--border", border + "px");
    let outer = clampInt(pick("outerwidth"), 0, 0, 20);
    if (params.has("outer")) outer = truthy(params.get("outer"), false) ? outer || 20 : 0; // older links
    stage.style.setProperty("--outer", outer + "px");
    document.getElementById("menuTransition").value = transition;
    document.getElementById("menuFit").value = fit === "cover" ? "cover" : "contain";

    stage.classList.toggle("fit-cover", fit === "cover");
    hud.classList.toggle("hidden", !showHud);
  }

  let photos = [];
  let queue = [];     // photos still to show in this cycle
  let history = [];   // slides already shown (1 to 200 photos each)
  let pos = -1;       // current position in history
  let busy = false;
  const orientations = new Map(); // url -> promise of "tall", "wide" or "square"
  let paused = false;
  let active = "A";
  let timer = null;
  let lastListHash = "";

  // ---- Wake Lock (best-effort; OS/browser may still dim/sleep) ----
  let wakeLock = null;

  async function requestWakeLock() {
    if (!keepAwake) return;
    if (!("wakeLock" in navigator)) {
      console.debug("Wake Lock API not supported");
      return;
    }

    // If we already have one, don't spam requests
    if (wakeLock) return;

    try {
      wakeLock = await navigator.wakeLock.request("screen");
      console.debug("Wake lock acquired");

      wakeLock.addEventListener("release", () => {
        console.debug("Wake lock released");
        wakeLock = null;
      });
    } catch (err) {
      console.warn("Wake lock request failed:", err);
      wakeLock = null;
    }
  }

  // Browsers commonly release wake locks when the tab loses visibility.
  document.addEventListener("visibilitychange", () => {
    if (!keepAwake) return;

    if (document.visibilityState === "visible") {
      requestWakeLock();
    } else {
      // We don't need to do anything here; release events will fire if it releases.
      // But we clear our reference to avoid thinking it's still held.
      wakeLock = null;
    }
  });
  // ---------------------------------------------------------------

  function setStatus(msg) {
    statusEl.textContent = msg;
  }

  function clampInt(v, def, min, max) {
    const n = parseInt(v, 10);
    if (Number.isNaN(n)) return def;
    return Math.max(min, Math.min(max, n));
  }

  function truthy(v, def) {
    if (v === null || v === undefined) return def;
    const s = String(v).toLowerCase().trim();
    return (s === "1" || s === "true" || s === "yes" || s === "on");
  }

  function validTransition(v) {
    let s = (v || "").toLowerCase().trim();
    s = OLD_CHOICES[s] || s;
    // A single effect can still be named in the URL, e.g. ?transition=spin.
    const known = s === "none" || Object.hasOwn(GROUPS, s) || Object.hasOwn(EFFECTS, s);
    return known ? s : "random";
  }

  const currentSlide = () => (active === "A" ? slideA : slideB);
  const nextSlide = () => (active === "A" ? slideB : slideA);

  function swapLayers() {
    const cur = currentSlide();
    const nxt = nextSlide();
    cur.classList.remove("visible");
    cur.classList.add("under");
    nxt.classList.remove("under");
    nxt.classList.add("visible");
    active = (active === "A") ? "B" : "A";
  }

  // Loads the photo and reports its orientation. Browsers apply EXIF rotation.
  // Smaller copies are much lighter on the screen's device.
  function source(photo) {
    if (!resizeTo) return photo.url;
    return `${photo.url.replace(/^\/photos\//, "/thumbs/")}&size=${resizeTo}`;
  }

  // "tall", "wide" or "square"; null if it cannot be loaded.
  function orientation(photo) {
    let found = orientations.get(photo.url);
    if (!found) {
      found = new Promise((resolve) => {
        const i = new Image();
        i.onload = () => resolve(i.naturalHeight > i.naturalWidth ? "tall" : i.naturalWidth > i.naturalHeight ? "wide" : "square");
        i.onerror = () => { orientations.delete(photo.url); resolve(null); };
        i.src = source(photo);
      });
      orientations.set(photo.url, found);
    }
    return found;
  }

  // A changed setting starts the show over at once. Work begun before that
  // stops at its next wait, so slow photos can't hold the change up.
  let run = 0;
  let hurryUntil = 0; // after a change, don't wait for photos beyond this time
  const STALE = new Error("the settings changed");
  async function current(promise) {
    const mine = run;
    const value = await promise;
    if (mine !== run) throw STALE;
    return value;
  }
  // Like current(), but gives undefined for a photo that is late after a change.
  function soon(promise) {
    if (!hurryUntil) return current(promise);
    const late = new Promise(resolve => setTimeout(resolve, Math.max(0, hurryUntil - Date.now())));
    return current(Promise.race([promise, late]));
  }

  // Names shown in the current cycle, oldest first. Saved so reloads don't restart it.
  const SEEN_KEY = "frameserve.seen";
  let seen = new Set();
  try { seen = new Set(JSON.parse(localStorage.getItem(SEEN_KEY)) || []); } catch {}

  function markSeen(slide) {
    for (const p of slide) { seen.delete(p.name); seen.add(p.name); }
    queue = queue.filter(p => !slide.some(s => s.name === p.name));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch {}
  }

  function refill() {
    queue = photos.slice();
    if (shuffle) {
      queue = photos.filter(p => !seen.has(p.name));
      if (!queue.length) { // everything has been shown: start a new cycle
        const last = new Set((history[history.length - 1] || []).map(p => p.name));
        seen.clear();
        queue = photos.filter(p => photos.length <= 2 || !last.has(p.name));
      }
    }
    if (!shuffle) return;
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  }

  // With tall frames a wide photo takes two side by side, and with wide frames
  // a tall photo takes two, one above the other, unless that is turned off.
  async function spanOf(photo) {
    const shape = await soon(orientation(photo));
    if (shape === null) return null; // broken file
    // Not known yet (undefined) counts as one frame.
    return shape && shape === { across: "wide", down: "tall" }[direction] ? 2 : 1;
  }

  // Takes the first upcoming photo of the wanted width, else the one shown longest ago.
  async function takePhoto(maxSpan, onScreen) {
    for (let i = 0; i < queue.length; i++) {
      if (onScreen.has(queue[i].name)) continue;
      const span = await spanOf(queue[i]);
      if (span !== null && span <= maxSpan) return { ...queue.splice(i, 1)[0], span };
    }
    const byName = new Map(photos.map(p => [p.name, p]));
    for (const name of [...seen]) {
      const p = byName.get(name);
      if (!p || onScreen.has(name)) continue;
      const span = await spanOf(p);
      if (span !== null && span <= maxSpan) return { ...p, span };
    }
    return null;
  }

  // Fills the grid line by line, along the direction a photo may take two
  // frames, so those never leave holes.
  async function buildGrid() {
    if (!queue.length) refill();
    queue.slice(0, total).forEach(orientation); // load them side by side
    const slide = [];
    const onScreen = new Set();
    const down = direction === "down";
    const [lines, length] = down ? [count, rows] : [rows, count];
    for (let line = 0; line < lines; line++) {
      for (let at = 0; at < length;) {
        let item = await takePhoto(length - at, onScreen);
        if (!item) {
          // Only double photos left for a single frame: use one anyway.
          item = await takePhoto(2, onScreen);
          if (item) item.span = 1;
        }
        if (!item) return slide.length ? slide : null;
        onScreen.add(item.name);
        slide.push({ ...item, row: down ? at : line, col: down ? line : at });
        at += item.span;
      }
    }
    slide.full = true;
    return slide;
  }

  // Changes one spot in the grid. A photo that takes two frames can replace two
  // that sit together, and two single photos can replace one that does.
  async function stepGrid(prev, locked) {
    const onScreen = new Set(prev.map(p => p.name));
    const step = (prev.step || 0) + 1;
    const age = (group) => Math.max(...group.map(p => p.since || 0));
    // One of those that have been up longest, so each stays about as long as chosen.
    const choose = (groups) => {
      const sorted = groups.map(g => [age(g), Math.random(), g]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return sorted[Math.floor(Math.random() * Math.ceil(sorted.length * 0.15))][2];
    };
    const [line, along] = direction === "down" ? ["col", "row"] : ["row", "col"];
    const wide = prev.filter(p => p.span === 2).map(p => [p]);
    const narrow = prev.filter(p => p.span === 1).map(p => [p]);
    const pairs = [];
    for (const [a] of narrow) {
      const next = narrow.find(([b]) => b[line] === a[line] && b[along] === a[along] + 1);
      if (next) pairs.push([a, next[0]]);
    }

    for (let i = 0; i < queue.length; i++) {
      if (onScreen.has(queue[i].name)) continue;
      const span = await spanOf(queue[i]);
      if (span === null) continue;
      const free = (group) => !group.some(p => locked.has(p.name));
      const groups = (span === 2 ? wide.concat(pairs) : narrow.concat(wide)).filter(free);
      if (!groups.length) continue;
      const item = { ...queue.splice(i, 1)[0], span };
      let out = choose(groups);
      let added = [item];
      if (span === 1 && out[0].span === 2) {
        onScreen.add(item.name);
        const second = await takePhoto(1, onScreen);
        if (second && second.span === 1) added.push(second);
        else if (narrow.some(free)) out = choose(narrow.filter(free));
        else { queue.unshift(item); return null; }
      }
      let at = out[0][along];
      added = added.map((p) => {
        const placed = { ...p, [line]: out[0][line], [along]: at, since: step };
        at += p.span;
        return placed;
      });
      const slide = prev.filter(p => out.indexOf(p) === -1).concat(added);
      slide.full = true;
      slide.step = step;
      return slide;
    }
    return null;
  }

  // Takes the next photo, plus enough others to fill the screen.
  async function buildSlide() {
    if (total > 1) return buildGrid();
    for (let tries = 0; tries <= photos.length; tries++) {
      if (!queue.length) refill();
      const first = queue.shift();
      if (!first) return null;
      if (await soon(orientation(first)) !== null) return [first]; // else a broken file: skip
    }
    return null;
  }

  // Replaces one photo of the current set. Returns null when the whole screen should change.
  async function buildOne(prev, locked) {
    if (!single || total < 2 || !prev || !prev.full) return null;
    if (!queue.length) refill();
    return stepGrid(prev, locked);
  }

  // Replaces the chosen number of photos. Returns null when the whole screen should change.
  async function buildStep() {
    let slide = history[history.length - 1];
    const locked = new Set();
    let result = null;
    for (let n = 0; n < changesAtOnce; n++) {
      const next = await buildOne(slide, locked);
      if (!next) break;
      for (const p of next) {
        if (!slide.some(q => q.name === p.name)) locked.add(p.name);
      }
      slide = result = next;
    }
    return result;
  }

  function updateStatus() {
    const names = (history[pos] || []).map(p => p.name).join(" + ");
    setStatus(`${device.name ? device.name + " • " : ""}${names} • ${photos.length} photos • ${paused ? "paused" : `${Number(seconds.toFixed(1))}s`} • ${shuffle ? "shuffle" : "ordered"} • fit=${fit}`);
  }

  // zoom = largest scale; drift = largest pan in percent (kept small enough to hide edges).
  const KEN_BURNS_LEVELS = {
    off: null,
    subtle: { zoom: 1.06, drift: 1 },
    medium: { zoom: 1.12, drift: 2 },
    strong: { zoom: 1.25, drift: 5 },
    extreme: { zoom: 1.4, drift: 8 },
  };

  function kenBurnsLevel(v) {
    const s = String(v || "").toLowerCase().trim();
    if (["0", "false", "no", "off"].indexOf(s) !== -1) return "off";
    return Object.prototype.hasOwnProperty.call(KEN_BURNS_LEVELS, s) ? s : "medium";
  }

  // Slow zoom and drift that runs for as long as the photo is on screen.
  function startKenBurns(img) {
    const level = KEN_BURNS_LEVELS[kenBurns];
    if (!level || !img.animate) return;
    const drift = () => ((Math.random() * 2 - 1) * level.drift).toFixed(2) + "%";
    const frames = [
      { transform: "scale(1) translate(0, 0)" },
      { transform: `scale(${level.zoom}) translate(${drift()}, ${drift()})` },
    ];
    if (Math.random() < 0.5) frames.reverse(); // zoom out instead of in
    img.animate(frames, {
      duration: Math.min(40, Math.max(12, stay)) * 1000,
      iterations: Infinity,
      direction: "alternate",
      easing: "ease-in-out",
    });
  }

  // Returns the photo at once; layer.ready tells when it can be drawn.
  function makeLayer(p) {
    const layer = document.createElement("div");
    layer.className = "layer";
    const img = document.createElement("img");
    img.className = "photo";
    img.alt = "";
    img.src = source(p);
    if (background === "blur") {
      const back = img.cloneNode();
      back.className = "backdrop";
      layer.appendChild(back);
    }
    layer.appendChild(img);
    startKenBurns(img);
    layer.ready = img.decode().catch(() => {});
    return layer;
  }

  // One effect per changing photo. In random mode they are all different
  // until every effect has been used.
  function pickEffects(n) {
    if (transition === "none") return Array(n).fill(undefined);
    const group = GROUPS[transition] || [transition];
    const names = [];
    while (names.length < n) {
      let pool = group.filter(name => name !== lastEffect);
      if (!pool.length) pool = [...group]; // a group of one
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      names.push(...pool.slice(0, n - names.length));
      lastEffect = names[names.length - 1];
    }
    return names.map(name => EFFECTS[name]);
  }

  // Start times for photos changing together: spread out in random order,
  // but all finished before the next change is due.
  function pickDelays(n) {
    if (n < 2) return Array(n).fill(0);
    const spread = Math.min(1000, Math.max(0, seconds * 1000 - durationMs) * 0.8);
    const delays = [...Array(n).keys()].map(i => spread * (i === 0 ? 0 : (i + Math.random() * 0.6 - 0.3) / (n - 1 + 0.3)));
    for (let i = n - 1; i > 0; i--) {
      const k = Math.floor(Math.random() * (i + 1));
      [delays[i], delays[k]] = [delays[k], delays[i]];
    }
    return delays;
  }

  function makeCell(item, layer) {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.style.gridArea = `${item.row + 1} / ${item.col + 1} / ${direction === "down" ? `span ${item.span} / span 1` : `span 1 / span ${item.span}`}`;
    cell.dataset.key = item.key;
    cell.appendChild(layer);
    return cell;
  }

  async function render(slide) {
    // Where each photo goes. A photo on its own has no stored position.
    const items = slide.map((p, i) => {
      const item = { photo: p, row: p.row || 0, col: p.col === undefined ? i : p.col, span: p.span || 1 };
      item.key = [p.url, item.row, item.col, item.span].join("|");
      return item;
    });
    const single1 = slide.length === 1 && slide[0].col === undefined;
    const columns = single1 ? 1 : slide[0].col === undefined ? slide.length : count;
    const layout = `${columns}x${single1 ? 1 : rows}`;
    // Until its delay is up, a photo stays in the starting state of its effect.
    const animate = (el, effect, delay = 0) => {
      if (!el.animate) return;
      // With no transition, a delayed photo still has to stay hidden until its turn.
      if (!effect && delay) el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay });
      else if (effect) el.animate(effect, { duration: durationMs, delay, fill: "backwards", easing: "ease-in-out" });
    };

    const onStage = currentSlide();
    const live = [...onStage.children].filter(c => !c.dataset.dead);
    const onScreen = new Set(live.map(c => c.dataset.key));
    const added = items.filter(item => !onScreen.has(item.key));
    const partial = !fresh && single && onStage.dataset.layout === layout && shown.length > 1 &&
      added.length <= 2 * changesAtOnce && added.length < items.length;

    if (partial) {
      // Lay the new frames over the old ones, then drop the old ones.
      const layers = added.map(item => makeLayer(item.photo));
      await soon(Promise.all(layers.map(layer => layer.ready)));
      const keys = new Set(items.map(item => item.key));
      const old = live.filter(c => !keys.has(c.dataset.key));
      const effects = pickEffects(added.length);
      const delays = pickDelays(added.length);
      added.forEach((item, i) => {
        onStage.appendChild(makeCell(item, layers[i]));
        animate(layers[i], effects[i], delays[i]);
      });
      for (const c of old) c.dataset.dead = "1";
      setTimeout(() => old.forEach(c => c.remove()), durationMs + Math.max(0, ...delays) + 50);
    } else {
      const layers = items.map(item => makeLayer(item.photo));
      await soon(Promise.all(layers.map(layer => layer.ready)));
      const target = nextSlide();
      target.textContent = "";
      clearTimeout(target.clearTimer);
      clearTimeout(target.enterTimer);
      target.classList.remove("entering");
      target.dataset.layout = layout;
      target.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
      target.style.gridTemplateRows = `repeat(${single1 ? 1 : rows}, minmax(0, 1fr))`;
      items.forEach((item, i) => target.appendChild(makeCell(item, layers[i])));
      // Several photos: each arrives its own way, with the old screen showing
      // behind until they land. A single photo moves as the whole screen.
      const several = items.length > 1;
      if (several) target.classList.add("entering");
      swapLayers();
      const effects = pickEffects(several ? items.length : 1);
      let settled = durationMs; // when the new screen has fully arrived
      if (several) {
        const delays = pickDelays(items.length);
        layers.forEach((layer, i) => animate(layer, effects[i], delays[i]));
        target.enterTimer = setTimeout(() => target.classList.remove("entering"), durationMs + Math.max(...delays));
        settled += Math.max(...delays);
      } else {
        animate(target, effects[0]);
      }
      // Unload the old screen once it is covered, or it keeps costing memory and CPU.
      onStage.clearTimer = setTimeout(() => { onStage.textContent = ""; }, settled + 50);
    }
    shown = slide;
    fresh = false;
    setPace(slide.length);
    updateStatus();
  }

  // For very fast timing, load the next few photos before they are needed.
  const ahead = new Map(); // url -> Image, kept so it stays in memory
  function preloadAhead() {
    if (seconds >= 1) return ahead.clear();
    const next = queue.slice(0, 32);
    const keep = new Set(next.map(source));
    for (const url of [...ahead.keys()]) if (!keep.has(url)) ahead.delete(url);
    for (const p of next) {
      const url = source(p);
      if (ahead.has(url)) continue;
      const img = new Image();
      img.src = url;
      img.decode().catch(() => {});
      ahead.set(url, img);
    }
  }

  // Flashes a notice while the next pictures are held up by the server making
  // resized copies. Returns a function to call once they are on screen.
  const banner = document.getElementById("cacheBanner");
  let bannerHide = null;

  function watchCacheWait() {
    if (!resizeTo) return () => {};
    let done = false;
    let poll = null;
    const check = async () => {
      try {
        const res = await fetch("/api/cache/status", { cache: "no-store" });
        const { creating } = await res.json();
        if (!done && creating > 0) {
          clearTimeout(bannerHide);
          banner.classList.add("show");
        }
      } catch {
        // no notice if the server can't say
      }
      if (!done) poll = setTimeout(check, 1000);
    };
    poll = setTimeout(check, 1000); // short waits need no notice
    return () => {
      done = true;
      clearTimeout(poll);
      clearTimeout(bannerHide);
      // Linger briefly so it doesn't flicker between slow changes.
      bannerHide = setTimeout(() => banner.classList.remove("show"), 1500);
    };
  }

  // step: +1 for next, -1 for previous
  async function show(step) {
    if (busy || !photos.length) return;
    busy = true;
    const mine = run;
    const stopWaiting = watchCacheWait();
    try {
      if (step < 0) {
        if (pos <= 0) return;
        pos--;
      } else if (pos < history.length - 1) {
        pos++;
      } else {
        const slide = await buildStep() || await buildSlide();
        if (!slide) return;
        history.push(slide);
        markSeen(slide);
        if (history.length > 100) history.shift();
        pos = history.length - 1;
      }
      await render(history[pos]);
      preloadAhead();
    } catch (err) {
      if (err !== STALE) throw err;
    } finally {
      stopWaiting();
      if (mine === run) {
        busy = false;
        hurryUntil = 0;
      }
    }
  }

  function startTimer() {
    stopTimer();
    const tick = () => {
      timer = setTimeout(tick, seconds * 1000);
      if (!paused) show(1);
    };
    timer = setTimeout(tick, seconds * 1000);
  }

  function stopTimer() {
    clearTimeout(timer);
    timer = null;
  }

  async function fetchPhotos() {
    const url = new URL("/api/photos", location.origin);
    url.searchParams.set("order", order);

    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) throw new Error(`api returned ${res.status}`);
    const data = await res.json();
    const list = data.photos || [];

    // Create a simple hash signature to detect changes
    const signature = JSON.stringify(list.map(p => [p.name, p.mtime]));

    photos = list;
    lastListHash = signature;
  }

  function refreshListPeriodically() {
    clearInterval(refreshTimer);
    refreshTimer = setInterval(async () => {
      try {
        const before = new Set(photos.map(p => p.url));
        const oldHash = lastListHash;
        await fetchPhotos();
        if (lastListHash === oldHash) return;

        const now = new Set(photos.map(p => p.url));
        const added = photos.filter(p => !before.has(p.url));
        queue = queue.filter(p => now.has(p.url));
        if (shuffle) {
          for (const p of added) queue.splice(Math.floor(Math.random() * (queue.length + 1)), 0, p);
        } else {
          queue.unshift(...added);
        }
        history = history.filter(s => s.every(p => now.has(p.url)));
        pos = history.length - 1;
      } catch {
        // ignore
      }
    }, refreshSeconds * 1000);
  }

  // ---- Phones and tablets ----
  const isTouch = window.matchMedia("(pointer: coarse)").matches;

  // Fullscreen is only allowed in response to a tap.
  // Returns true if this tap was used to enter fullscreen.
  function enterFullscreen() {
    if (!isTouch || !wantFullscreen) return false;
    const root = document.documentElement;
    const installed = window.matchMedia("(display-mode: fullscreen)").matches;
    const enter = root.requestFullscreen || root.webkitRequestFullscreen;
    if (installed || !enter || document.fullscreenElement || document.webkitFullscreenElement) return false;
    Promise.resolve(enter.call(root, { navigationUI: "hide" })).catch(() => {});
    return true;
  }

  // Click or tap: right half goes forward, left half goes back.
  function bindClicks() {
    stage.addEventListener("click", async (e) => {
      if (hud.contains(e.target)) return;
      if (!menu.classList.contains("hidden")) {
        menu.classList.add("hidden"); // tapping outside closes the menu
        return;
      }
      requestWakeLock();
      if (enterFullscreen()) return; // first tap only goes fullscreen
      startTimer(); // give the chosen photo its full time
      await show(e.clientX >= window.innerWidth / 2 ? 1 : -1);
    });
  }

  function bindKeys() {
    window.addEventListener("keydown", async (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return; // typing in the menu
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        paused = !paused;
        updateStatus();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        await show(1);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        await show(-1);
        return;
      }
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.();
        } else {
          document.exitFullscreen?.();
        }
        return;
      }
      if (e.key.toLowerCase() === "h") {
        e.preventDefault();
        hud.classList.toggle("hidden");
        return;
      }
    });
  }

  // Start over with a fresh slide after a setting changes, without reloading
  // the page (a reload would drop fullscreen).
  async function restart() {
    const mine = ++run;
    const awakeBefore = keepAwake;
    const orderBefore = order;
    const shuffleBefore = shuffle;
    applyConfig();
    stopTimer();
    busy = false;
    history = [];
    pos = -1;
    if (!keepAwake && wakeLock) wakeLock.release();
    else if (keepAwake && !awakeBefore) requestWakeLock();
    if (order !== orderBefore || !photos.length) {
      try { await fetchPhotos(); } catch {} // keep the list there is
      if (mine !== run) return; // changed again meanwhile
    }
    // Photos already on screen come first: they are loaded, so the change shows at once.
    queue = [];
    refill();
    const kept = order !== orderBefore || shuffle !== shuffleBefore ? [] : shown.map(p => photos.find(q => q.url === p.url)).filter(Boolean);
    queue = kept.concat(queue.filter(p => !kept.includes(p)));
    fresh = true;
    hurryUntil = Date.now() + 1000;
    startTimer();
    refreshListPeriodically();
    await show(1);
  }

  async function fetchConfig() {
    const res = await fetch("/api/config", { cache: "no-store" });
    if (!res.ok) return false;
    const text = await res.text();
    if (text === configText) return false;
    serverConfig = JSON.parse(text);
    configText = text;
    return true;
  }

  // Picks up changes saved on the settings page.
  function watchConfig() {
    setInterval(async () => {
      try {
        const newConfig = await fetchConfig();
        const newDevice = await fetchDevice();
        if (newDevice) convertOld();
        if (newConfig || newDevice) await restart();
      } catch {
        // ignore; try again next time
      }
    }, 5000);
  }

  // Turning the device or resizing the window can call for another grid.
  function watchScreen() {
    let wait = null;
    window.addEventListener("resize", () => {
      clearTimeout(wait);
      wait = setTimeout(async () => {
        const before = [count, rows, direction].join();
        applyConfig();
        if ([count, rows, direction].join() !== before) await restart();
      }, 300);
    });
  }

  const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

  function toggleFullscreen() {
    const root = document.documentElement;
    const action = isFullscreen()
      ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
      : (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: "hide" });
    Promise.resolve(action).catch((err) => console.warn("Full screen failed:", err));
  }

  function bindFullscreenButton() {
    const root = document.documentElement;
    // Some browsers (notably iPhone Safari) cannot make a page full screen.
    if (!root.requestFullscreen && !root.webkitRequestFullscreen) {
      fullscreenButton.remove();
      return;
    }
    fullscreenButton.addEventListener("click", () => {
      toggleFullscreen();
      menu.classList.add("hidden");
    });
    const relabel = () => { fullscreenButton.textContent = isFullscreen() ? "Exit full screen" : "Full screen"; };
    document.addEventListener("fullscreenchange", relabel);
    document.addEventListener("webkitfullscreenchange", relabel);
  }

  function bindMenu() {
    bindFullscreenButton();
    let hideTimer = null;
    const reveal = () => {
      menuButton.classList.add("show");
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => menuButton.classList.remove("show"), 4000);
    };
    window.addEventListener("pointermove", reveal);
    window.addEventListener("pointerup", reveal);
    menuButton.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("hidden");
    });
    // The settings page in another tab can make this browser a different device.
    window.addEventListener("storage", (e) => {
      if (e.key === Devices.ID_KEY && e.newValue !== device.id) location.reload();
    });
    window.addEventListener("pageshow", async (e) => { if (e.persisted && await fetchDevice()) restart(); });
    menu.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (e.target.id !== "menuDefault") return;
      saveDevice(null);
      [...SETTING_KEYS, "pair", "single"].forEach(k => params.delete(k));
      menu.classList.add("hidden");
      await restart();
    });
    for (const input of sliders) {
      input.addEventListener("input", () => { // while dragging
        const { key } = input.dataset;
        if (key === "grid" || key === "shape") {
          exactGrid = null; // the sliders take over from the address
          if (key === "shape") slider("grid").max = Grid.layout(1, input.value, screenSize()).max;
          showSlider(slider("grid"));
        } else if (key === "changes") {
          // No more than the frames on screen.
          const grid = shownGrid();
          input.value = Math.min(Number(input.value), grid.count * grid.rows);
        }
        if (key === "stay" || key === "changes") fixedSeconds = 0; // these take over from the address
        showSlider(input);
        ["stay", "changes", "duration"].forEach(k => showSlider(slider(k)));
      });
    }
    menu.addEventListener("change", async (e) => {
      const { key } = e.target.dataset;
      if (!key) return;
      const changes = { [key]: choice(e.target) };
      if (key === "grid" || key === "shape") {
        // A link's exact grid gives way to both sliders.
        if (["count", "rows", "pair"].some(k => params.has(k))) {
          for (const k of ["grid", "shape"]) changes[k] = choice(slider(k));
        }
        // Saved together, so the starting shape or size can't change the other later.
        else if (key === "grid") changes.shape = choice(slider("shape"));
        else changes.grid = deviceValue("grid") ?? slider("grid").value;
        ["count", "rows", "pair"].forEach(k => params.delete(k));
      }
      if (key === "changes") params.delete("single");
      if (key === "stay" || key === "changes") params.delete("seconds");
      // Saved with the others, so a new device's starting time doesn't change with them.
      if (["grid", "shape", "changes"].includes(key) && deviceValue("stay") === null) changes.stay = choice(slider("stay"));
      saveDevice(changes);
      Object.keys(changes).forEach(k => params.delete(k));
      await restart();
    });
    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
      if (e.key.toLowerCase() === "m") menu.classList.toggle("hidden");
      if (e.key === "Escape") menu.classList.add("hidden");
    });
  }

  async function boot() {
    try { await fetchConfig(); } catch {} // built-in defaults if unreachable
    await joinDevice();
    convertOld();
    applyConfig();
    bindMenu();
    watchConfig();
    watchScreen();
    bindKeys();
    bindClicks();

    // Best-effort attempt to keep screen awake while visible.
    // Note: Some platforms require user interaction or may ignore due to power settings.
    requestWakeLock();

    try {
      setStatus("Loading photos…");
      await fetchPhotos();

      if (!photos.length) {
        setStatus("No photos found in /photos (mount your directory).");
        hud.classList.remove("hidden");
      } else {
        await show(1);
      }

      startTimer();
      refreshListPeriodically();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
      hud.classList.remove("hidden");
    }
  }

  boot();
})();
