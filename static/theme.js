// Day, night or auto look for the menus and pages. Auto follows the device's
// own light or dark setting. The last choice is remembered so pages open in it.
const Theme = (() => {
  const KEY = "frameserve.look";
  const prefersLight = window.matchMedia("(prefers-color-scheme: light)");
  let mode = "auto";
  try { mode = localStorage.getItem(KEY) || mode; } catch {}

  function apply() {
    const day = mode === "day" || (mode !== "night" && prefersLight.matches);
    document.documentElement.dataset.theme = day ? "day" : "night";
  }

  prefersLight.addEventListener?.("change", apply);
  apply();

  return {
    set(value) {
      mode = ["day", "night"].includes(value) ? value : "auto";
      try { localStorage.setItem(KEY, mode); } catch {}
      apply();
    },
  };
})();
