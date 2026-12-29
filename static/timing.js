// Shared by the slideshow and the settings page. Works out how often photos
// change, and how long a change takes, from how many should change in 10 seconds.
const Timing = (() => {
  const MOST = 250;
  const START = 2; // used if a value can't be read
  function limit(pace) {
    const n = pace === "" ? NaN : Number(pace);
    return Number.isNaN(n) ? START : Math.max(1, Math.min(MOST, Math.round(n)));
  }

  // Seconds from one change to the next, when each changes this many photos.
  const between = (pace, photos) => 10 * photos / limit(pace);

  // Seconds a change takes: 2 at 1 photo in 10 seconds, shrinking gradually to 0.5
  // at 50, 0.3 at 150 and 0.18 at 250. Changes in different frames overlap, but a frame always
  // settles before its own turn comes again.
  function transition(every, onScreen, photos) {
    const rate = Math.max(1, Math.min(MOST, 10 / every));
    const length = rate <= 50 ? 2 * Math.pow(0.25, (rate - 1) / 49) : 0.5 * Math.pow(0.6, (rate - 50) / 100);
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

  return { limit, between, transition, chosen };
})();
