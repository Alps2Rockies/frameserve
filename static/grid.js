// Shared by the slideshow and the settings page. Works out how many photos fit
// across and down from the grid size, the frame shape and the screen.
const Grid = (() => {
  const MAX = 20;   // photos across or down...
  const SHORT = 10; // ...but only one direction may exceed this
  // Width divided by height, from tall to wide. The shape setting counts from the middle.
  const SHAPES = [["1:2", 1 / 2], ["9:16", 9 / 16], ["2:3", 2 / 3], ["3:4", 3 / 4], ["1:1", 1],
    ["4:3", 4 / 3], ["3:2", 3 / 2], ["16:9", 16 / 9], ["2:1", 2]];
  const MIDDLE = 4;
  const USUAL = { w: 1920, h: 1080 }; // for a screen that hasn't told its size

  const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || 0));
  const shapeOf = (shape) => SHAPES[limit(shape, -MIDDLE, MIDDLE) + MIDDLE];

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
        const score = off(got.count, count) + off(got.rows, rows) + off(shapeOf(shape)[1], frame) / 100;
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
    return { grid: limit(grid ?? start.grid, 1, MAX), shape: limit(shape ?? start.shape, -MIDDLE, MIDDLE), old };
  }

  function shapeName(shape) {
    const [name, ratio] = shapeOf(shape);
    return ratio === 1 ? "Square" : `${ratio < 1 ? "Tall" : "Wide"} (${name})`;
  }

  // "1920x1080" as reported by a device.
  function parse(text) {
    const [w, h] = String(text || "").split("x").map(Number);
    return w > 0 && h > 0 ? { w, h } : USUAL;
  }

  return { MAX, SHORT, layout, closest, chosen, shapeName, parse };
})();
