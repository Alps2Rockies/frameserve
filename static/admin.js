(() => {
  const form = document.getElementById("settings");
  const result = document.getElementById("result");
  const save = document.getElementById("save");
  const fields = [...form.elements].filter(e => e.name);
  // These belong to this screen, shared with the slideshow's ☰ menu.
  // The cache size belongs to the server.
  const screenFields = fields.filter(f => f.name !== "cachemb");
  const storeKey = (name) => `frameserve.${name === "background" ? "bg" : name}`;
  let serverConfig = {};

  const sliders = fields.filter(f => f.type === "range");
  function showSlider(f) {
    const value = Number(f.value);
    let text = String(value);
    if (f.name === "changes" && !value) text = "All";
    else if (f.name === "seconds" || f.name === "duration") text = `${value.toFixed(1)} s`;
    f.parentElement.querySelector("output").textContent = text;
  }
  // The grid is at most 16 by 8 either way.
  const PARTNER = { count: "rows", rows: "count" };
  // Photos changed at once can't exceed the frames on screen (across × down).
  function pullChanges() {
    const { count, rows, changes } = form.elements;
    const frames = Number(count.value) * Number(rows.value);
    if (Number(changes.value) > frames) changes.value = frames;
    showSlider(changes);
  }
  for (const f of sliders) {
    f.addEventListener("input", () => {
      showSlider(f);
      if (f.name === "changes") pullChanges();
      const other = form.elements[PARTNER[f.name]];
      if (other && Number(f.value) > 8 && Number(other.value) > 8) {
        other.value = 8;
        showSlider(other);
      }
    });
    // On release, so dragging past a small number doesn't pull it down.
    if (PARTNER[f.name]) f.addEventListener("change", pullChanges);
  }

  function stored(name) {
    try { return localStorage.getItem(storeKey(name)); } catch { return null; }
  }

  // Shows what this screen is using: its own choices, else the server's.
  function fill() {
    for (const f of fields) {
      const own = f.name === "cachemb" ? null : stored(f.name);
      const value = own ?? serverConfig[f.name];
      if (f.type === "checkbox") f.checked = String(value) === "true" || value === "1";
      else f.value = value === "all" ? 0 : value;
    }
    const { count, rows } = form.elements;
    if (Number(count.value) > 8 && Number(rows.value) > 8) {
      if (stored("rows") !== null && stored("count") === null) count.value = 8;
      else rows.value = 8;
    }
    sliders.forEach(showSlider);
    pullChanges();
  }

  async function load() {
    try {
      const res = await fetch("/api/config", { cache: "no-store" });
      if (!res.ok) throw new Error();
      serverConfig = await res.json();
      fill();
      save.disabled = false;
      result.textContent = "";
    } catch {
      result.textContent = "Could not load settings. Reload the page.";
    }
  }

  const cacheStatus = document.getElementById("cacheStatus");
  const clearButton = document.getElementById("clearCache");
  async function cache(options) {
    const res = await fetch("/api/cache", { cache: "no-store", ...options });
    if (!res.ok) throw new Error();
    const { files, bytes } = await res.json();
    return `${(bytes / 1048576).toFixed(1)} MB used by ${files} resized photos.`;
  }
  const showCache = async () => {
    try {
      cacheStatus.textContent = await cache();
    } catch {
      cacheStatus.textContent = "Could not read the cache.";
    }
  };
  clearButton.addEventListener("click", async () => {
    clearButton.disabled = true;
    try {
      cacheStatus.textContent = "Cleared. " + await cache({ method: "POST", headers: { "Content-Type": "application/json" } });
    } catch {
      cacheStatus.textContent = "Could not clear the cache.";
    }
    clearButton.disabled = false;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      for (const f of screenFields) {
        localStorage.setItem(storeKey(f.name), f.type === "checkbox" ? String(f.checked) : f.value);
      }
    } catch {
      result.textContent = "Not saved: this browser is blocking storage.";
      return;
    }
    const cachemb = Number(form.elements.cachemb.value);
    if (cachemb === serverConfig.cachemb) {
      result.textContent = "Saved for this screen.";
      return;
    }
    result.textContent = "Saving…";
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cachemb }),
      });
      if (!res.ok) throw new Error(await res.text());
      serverConfig.cachemb = cachemb;
      showCache(); // a smaller limit removes old copies
      result.textContent = "Saved.";
    } catch (err) {
      result.textContent = "Cache size not saved: " + err.message;
    }
  });

  document.getElementById("useDefault").addEventListener("click", () => {
    try {
      for (const f of screenFields) localStorage.removeItem(storeKey(f.name));
    } catch {
      // storage blocked: nothing was remembered
    }
    fill();
    result.textContent = "This screen is back to the defaults.";
  });

  // Follow changes made in the slideshow's menu in another tab.
  // The slideshow also stores its photo history, which must not reset the form.
  const screenKeys = new Set(screenFields.map(f => storeKey(f.name)));
  window.addEventListener("storage", (e) => {
    if (e.key === null || screenKeys.has(e.key)) fill();
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) fill(); });

  load();
  showCache();
})();
