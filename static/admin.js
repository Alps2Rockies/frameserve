(() => {
  const form = document.getElementById("settings");
  const result = document.getElementById("result");
  const save = document.getElementById("save");
  const fields = [...form.elements].filter(e => e.name);
  // These belong to the chosen device, shared with its ☰ menu.
  // The cache size belongs to the server.
  const screenFields = fields.filter(f => f.name !== "cachemb");
  let serverConfig = {};
  let device = null;    // the one being edited: { id, name, settings }
  let shownText = "";   // what the form was filled from
  let dirty = false;    // unsaved edits, which a refresh must not overwrite
  const picker = document.getElementById("device");
  const nameInput = document.getElementById("deviceName");
  const deviceStatus = document.getElementById("deviceStatus");
  const deviceButtons = ["rename", "adopt", "deleteDevice", "useDefault"].map(id => document.getElementById(id));

  const sliders = fields.filter(f => f.type === "range");
  function showSlider(f) {
    const value = Number(f.value);
    let text = String(value);
    if (f.name === "changes" && !value) text = "All";
    else if (f.name === "seconds" || f.name === "duration") text = `${value.toFixed(1)} s`;
    else if (f.name === "border") text = `${value} px`;
    else if (f.name === "outerwidth") text = value ? `${value} px` : "Off";
    f.parentElement.querySelector("output").textContent = text;
  }
  // The grid is at most 20 by 10 either way.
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
      if (other && Number(f.value) > 10 && Number(other.value) > 10) {
        other.value = 10;
        showSlider(other);
      }
    });
    // On release, so dragging past a small number doesn't pull it down.
    if (PARTNER[f.name]) f.addEventListener("change", pullChanges);
  }

  function stored(name) {
    return device?.settings[name === "background" ? "bg" : name] ?? null;
  }

  const backgrounds = document.getElementById("backgroundPicker");
  function showBackground() {
    backgrounds.querySelector(".swatch-name").textContent = backgrounds.querySelector(":checked")?.title ?? "";
  }
  backgrounds.addEventListener("change", showBackground);

  // Shows what the device is using: its own choices, else the server's.
  function fill() {
    for (const f of fields) {
      const own = f.name === "cachemb" ? null : stored(f.name);
      const value = own ?? serverConfig[f.name];
      if (f.type === "checkbox") f.checked = String(value) === "true" || value === "1";
      else if (f.name === "transition" && (value === "slide-right" || value === "slide-up")) f.value = "slide";
      else if (f.type === "radio") f.checked = f.value === (value === "purple" ? "black" : value); // purple is gone
      else f.value = value === "all" ? 0 : value;
    }
    const { count, rows } = form.elements;
    if (Number(count.value) > 10 && Number(rows.value) > 10) {
      if (stored("rows") !== null && stored("count") === null) count.value = 10;
      else rows.value = 10;
    }
    sliders.forEach(showSlider);
    showBackground();
    pullChanges();
    themePicker.show(form.elements.theme.value);
  }

  // Lists the devices and fills the form from the chosen one.
  async function refresh(wanted) {
    const list = await Devices.list();
    const mine = Devices.myId();
    const ids = list.map(d => d.id);
    const id = [wanted, device?.id, mine, ids[0]].find(x => ids.includes(x)) || "";
    picker.replaceChildren(...list.map(d => new Option(d.id === mine ? `${d.name} (this screen)` : d.name, d.id)));
    picker.value = id;
    picker.disabled = !list.length;
    for (const b of deviceButtons) b.disabled = !id;
    nameInput.disabled = !id;

    const next = id ? await Devices.get(id) : null;
    const text = JSON.stringify(next);
    const switched = next?.id !== device?.id;
    if (switched || (!dirty && text !== shownText)) {
      device = next;
      shownText = text;
      dirty = false;
      if (document.activeElement !== nameInput || switched) nameInput.value = device?.name ?? "";
      fill();
    }
    // This page follows the look of the screen it is open on.
    if (id && id === mine) Theme.set(device.settings.theme ?? serverConfig.theme);
    const entry = list.find(d => d.id === id);
    deviceStatus.textContent = entry
      ? `Last used ${new Date(entry.lastseen * 1000).toLocaleString()}.`
      : "No devices yet. Open the slideshow on a screen and it will appear here.";
  }

  async function load() {
    try {
      const res = await fetch("/api/config", { cache: "no-store" });
      if (!res.ok) throw new Error();
      serverConfig = await res.json();
      fill();
      await refresh();
      save.disabled = false;
      result.textContent = "";
    } catch {
      result.textContent = "Could not load settings. Reload the page.";
    }
  }

  // Runs a device action and reports what happened.
  async function act(work, done) {
    try {
      await work();
      result.textContent = done;
    } catch (err) {
      result.textContent = "Not done: " + (err.message || "could not reach the server.");
    }
  }

  picker.addEventListener("change", () => {
    dirty = false;
    act(() => refresh(picker.value), "");
  });
  for (const f of fields) f.addEventListener("input", () => { dirty = true; });

  const rename = () => act(async () => {
    const name = nameInput.value.trim();
    if (!name) throw new Error("enter a name.");
    await Devices.change({ id: device.id, name });
    nameInput.blur();
    await refresh();
  }, "Renamed.");
  document.getElementById("rename").addEventListener("click", rename);
  nameInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // don't save the whole form
    rename();
  });

  document.getElementById("adopt").addEventListener("click", () => act(async () => {
    Devices.setMyId(device.id);
    await refresh();
  }, "This screen now uses these settings."));

  document.getElementById("deleteDevice").addEventListener("click", () => {
    if (!confirm(`Delete "${device.name}" and its settings?`)) return;
    act(async () => {
      await Devices.remove(device.id);
      dirty = false;
      await refresh();
    }, "Device deleted.");
  });

  // The look changes as soon as it is picked, without pressing Save.
  let themeSaving = Promise.resolve(); // quick taps are saved in order
  const themePicker = Theme.picker(document.getElementById("themePicker"), (theme) => {
    form.elements.theme.value = theme;
    if (!device) return Theme.set(theme);
    const { id } = device;
    if (id === Devices.myId()) Theme.set(theme);
    themeSaving = themeSaving.then(() => act(async () => {
      const reply = await Devices.change({ id, settings: { theme } });
      if (device?.id !== id) return;
      device = reply;
      shownText = JSON.stringify(reply);
    }, "Day / Night saved."));
  });

  const cacheStatus = document.getElementById("cacheStatus");
  const clearButton = document.getElementById("clearCache");
  async function cache(options) {
    const res = await fetch("/api/cache", { cache: "no-store", ...options });
    if (!res.ok) throw new Error();
    const { files, bytes, photos } = await res.json();
    return `${photos} photos in total. ${files} resized copies, using ${(bytes / 1048576).toFixed(1)} MB.`;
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
    if (device) {
      const settings = {};
      for (const f of screenFields) {
        if (f.type === "radio" && !f.checked) continue;
        settings[f.name === "background" ? "bg" : f.name] = f.type === "checkbox" ? String(f.checked) : f.value;
      }
      try {
        const reply = await Devices.change({ id: device.id, settings });
        device = reply;
        shownText = JSON.stringify(reply);
        dirty = false;
        if (device.id === Devices.myId()) Theme.set(settings.theme);
      } catch (err) {
        result.textContent = "Not saved: " + (err.message || "could not reach the server.");
        return;
      }
    }
    const cachemb = Number(form.elements.cachemb.value);
    if (cachemb === serverConfig.cachemb) {
      result.textContent = device ? `Saved for ${device.name}.` : "Saved.";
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

  document.getElementById("useDefault").addEventListener("click", () => act(async () => {
    await Devices.change({ id: device.id, reset: true });
    dirty = false;
    await refresh();
  }, "Back to the defaults."));

  // Follow changes made in a device's own menu.
  setInterval(() => { refresh().catch(() => {}); }, 5000);

  load();
  showCache();
})();
