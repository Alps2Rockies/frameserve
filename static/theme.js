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

  // Sun, moon and a half-filled circle.
  const MODES = {
    day: ["Day", "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM3.5 4.9l1.4-1.4 2.8 2.8-1.4 1.4zM16.3 17.7l1.4-1.4 2.8 2.8-1.4 1.4zM3.5 19.1l2.8-2.8 1.4 1.4-2.8 2.8zM16.3 6.3l2.8-2.8 1.4 1.4-2.8 2.8z"],
    night: ["Night", "M14 2a10 10 0 1 0 8 14A8 8 0 0 1 14 2z"],
    auto: ["Auto", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2v16a8 8 0 0 1 0-16z"],
  };

  function icon(name) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", MODES[name][1]);
    svg.append(path);
    return svg;
  }

  function button(name, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "theme-button";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.append(icon(name));
    return b;
  }

  // One icon showing the current mode; tapping it reveals all three.
  function picker(box, onPick) {
    let current = "auto";
    const toggle = button(current, "Day / Night");
    const choices = document.createElement("span");
    choices.className = "theme-choices";
    choices.hidden = true;
    const buttons = Object.entries(MODES).map(([name, [label]]) => {
      const b = button(name, label);
      b.dataset.mode = name;
      b.addEventListener("click", () => {
        open(false);
        show(name);
        onPick(name);
      });
      choices.append(b);
      return b;
    });
    // The three choices take the icon's place; picking one puts it back.
    function open(yes) {
      choices.hidden = !yes;
      toggle.hidden = yes;
    }
    toggle.addEventListener("click", () => open(true));

    function show(value) {
      current = MODES[value] ? value : "auto";
      toggle.replaceChildren(icon(current));
      toggle.title = `Day / Night: ${MODES[current][0]}`;
      for (const b of buttons) b.classList.toggle("selected", b.dataset.mode === current);
    }

    box.classList.add("theme-picker");
    box.append(toggle, choices);
    show(current);
    return { show };
  }

  prefersLight.addEventListener?.("change", apply);
  apply();

  return {
    picker,
    set(value) {
      mode = ["day", "night"].includes(value) ? value : "auto";
      try { localStorage.setItem(KEY, mode); } catch {}
      apply();
    },
  };
})();
