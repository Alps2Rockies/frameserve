// Shared by the slideshow and the settings page. Works out how often photos
// change, and how long a change takes, from how many should change in 10 seconds.
const Timing = (() => {
  // The slider runs from 0 to 50. Its first step, 0, is one photo every 20 seconds.
  const MOST = 50;
  const START = 2; // used if a value can't be read
  function limit(pace) {
    const n = pace === "" ? NaN : Number(pace);
    if (Number.isNaN(n)) return START;
    return n < 0.75 ? 0 : Math.min(MOST, Math.round(n));
  }
  const text = (pace) => limit(pace) === 0 ? "½" : String(limit(pace));

  // Seconds from one change to the next, when each changes this many photos.
  const between = (pace, photos) => 10 * photos / (limit(pace) || 0.5);

  // Seconds a change takes: 3 at the slowest step, then 2 at 1 photo in 10 seconds,
  // shrinking gradually to 0.5 at 50.
  // Changes in different frames overlap, but a frame always settles before its
  // own turn comes again.
  function transition(every, onScreen, photos) {
    const rate = Math.max(1, Math.min(MOST, 10 / every));
    const length = every >= 20 ? 3 : 2 * Math.pow(0.25, (rate - 1) / (MOST - 1));
    const turn = every * Math.max(1, onScreen / photos); // until the same frame changes again
    return Math.min(length, turn * (onScreen > photos ? 0.8 : 0.9));
  }

  // A device's choice, else the closest match to what an earlier version saved:
  // how long each photo stays, or the time between changes and photos in each.
  function chosen(settings, config, frames) {
    const { pace, stay, seconds, changes } = settings;
    if (pace != null) return { pace: limit(pace), old: false };
    if (stay != null) return { pace: limit(10 * frames / (Number(stay) || 10)), old: true };
    const old = seconds != null || changes != null;
    const many = Number(changes ?? (old ? config.changes : null) ?? 1) || frames; // 0 or "all"
    return { pace: limit(10 * Math.min(many, frames) / (Number(seconds ?? config.seconds) || 5)), old };
  }

  return { limit, text, between, transition, chosen };
})();
