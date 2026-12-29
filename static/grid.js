// Shared by the slideshow and the settings page. Works out how many photos fit
// across and down from the grid size, the frame shape and the screen.
const Grid = (() => {
  const MAX = 24;   // photos across or down...
  const SHORT = 12; // ...but only one direction may exceed this
  // Width divided by height, from tall to wide. The slider counts from the middle.
  const SHAPES = [["1:2", 1 / 2], ["9:16", 9 / 16], ["2:3", 2 / 3], ["3:4", 3 / 4], ["4:5", 4 / 5],
    ["1:1", 1], ["5:4", 5 / 4], ["4:3", 4 / 3], ["3:2", 3 / 2], ["16:9", 16 / 9], ["2:1", 2]];
  const MIDDLE = 5;
  const USUAL = { w: 1920, h: 1080 }; // for a screen that hasn't told its size

  const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || 0));
  const shapeOf = (shape) => SHAPES[limit(shape, -MIDDLE, MIDDLE) + MIDDLE];

  // Shapes are saved by name, such as "4:3". An earlier version saved a number
  // from -4 to 4, before 4:5 and 5:4 were added.
  const NUMBERED = ["1:2", "9:16", "2:3", "3:4", "1:1", "4:3", "3:2", "16:9", "2:1"];
  const shapeValue = (shape) => shapeOf(shape)[0];
  function shapeIndex(value) {
    const found = SHAPES.findIndex(([name]) => name === String(value));
    return found >= 0 ? found - MIDDLE : shapeIndex(NUMBERED[limit(value, -4, 4) + 4]);
  }

  // size is the number of photos along the longer side of the grid.
  function layout(size, shape, screen) {
    const ratio = screen.w / screen.h / shapeOf(shape)[1]; // across per down
    const long = Math.max(ratio, 1 / ratio);
    // Stop where the shorter side would need clearly more than it is allowed.
    let max = SHORT;
    while (max < MAX && (max + 1) / long <= SHORT * 1.15) max++;
    const n = limit(size, 1, max);
    // Whichever whole number keeps the frames closest to the chosen shape.
    const exact = n / long;
    const low = Math.max(1, Math.floor(exact));
    const other = Math.min(exact / low > (low + 1) / exact ? low + 1 : low, n > SHORT ? SHORT : n);
    return ratio >= 1 ? { count: n, rows: other, max } : { count: other, rows: n, max };
  }

  // The settings closest to a grid saved by an earlier version as across and down.
  function closest(count, rows, screen) {
    const off = (a, b) => Math.abs(Math.log(a / b));
    const frame = (screen.w / count) / (screen.h / rows);
    let best = null;
    for (let shape = -MIDDLE; shape <= MIDDLE; shape++) {
      for (let grid = 1; grid <= MAX; grid++) {
        const got = layout(grid, shape, screen);
        if (grid > got.max) break;
        // The same grid first, then the frames it had, leaning slightly to square.
        const score = off(got.count, count) + off(got.rows, rows) +
          off(shapeOf(shape)[1], frame) / 100 + Math.abs(shape) / 5000 +
          // One row of upright frames gave a horizontal photo the whole screen; tall frames keep it large.
          (rows === 1 && count > 1 && frame < 1 && shape >= 0 ? 0.01 : 0);
        if (!best || score < best.score) best = { score, grid, shape };
      }
    }
    return { grid: best.grid, shape: best.shape };
  }

  // A device's grid settings, else the server's starting grid.
  function chosen(settings, config, screen) {
    const { grid, shape, count, rows } = settings;
    const old = grid == null && (count != null || rows != null);
    const start = old
      ? closest(limit(count ?? config.count ?? 2, 1, MAX), limit(rows ?? config.rows ?? 1, 1, MAX), screen)
      : closest(limit(config.count ?? 2, 1, MAX), limit(config.rows ?? 1, 1, MAX), USUAL);
    return { grid: limit(grid ?? start.grid, 1, MAX), shape: shape != null ? shapeIndex(shape) : grid != null ? 0 : start.shape, old };
  }

  function shapeName(shape) {
    const [name, ratio] = shapeOf(shape);
    return ratio === 1 ? "Square" : `${ratio < 1 ? "Tall" : "Wide"} (${name})`;
  }

  // Which way a photo may take two frames: "across" for wide photos in tall
  // frames, "down" for tall photos in wide frames, else "".
  function doubling({ count, rows }, shape, screen, allowed) {
    const frame = (screen.w / count) / (screen.h / rows);
    if (allowed && shape < 0 && frame < 1 && count > 1) return "across";
    if (allowed && shape > 0 && frame > 1 && rows > 1) return "down";
    return "";
  }

  // Photos that take two frames leave room for fewer.
  function images({ count, rows }, direction) {
    const n = count * rows;
    return `${direction ? "up to " : ""}${n} ${n === 1 ? "image" : "images"}`;
  }

  // "1920x1080" as reported by a device.
  function parse(text) {
    const [w, h] = String(text || "").split("x").map(Number);
    return w > 0 && h > 0 ? { w, h } : USUAL;
  }

  return { MAX, SHORT, layout, closest, chosen, shapeName, shapeValue, doubling, images, parse };
})();
