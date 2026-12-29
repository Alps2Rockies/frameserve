// Shared by the slideshow and the settings page. Works out how often to change
// photos from how long each one stays and how many change at once.
const Timing = (() => {
  // The steps of the "Time each photo stays" slider, in seconds.
  const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 90, 120, 180, 240, 300];
  const FASTEST = 0.2; // shortest time between changes

  // The closest step, by ratio.
  function step(stay) {
    const off = (s) => Math.abs(Math.log(s / Math.max(0.01, Number(stay) || 10)));
    return STEPS.reduce((best, s, i) => off(s) < off(STEPS[best]) ? i : best, 0);
  }

  // changes: photos changed at once, 0 for all.
  const share = (frames, changes) => changes ? Math.min(changes, frames) / frames : 1;
  const between = (stay, frames, changes) => Math.max(FASTEST, stay * share(frames, changes));

  const count = (changes, start) => changes === "all" ? 0 : Math.max(0, Number(changes ?? start ?? 1) || 0);

  // A device's choice. Earlier versions saved the time between changes instead,
  // so keep how long photos stayed up on that grid.
  function chosen(settings, config, frames) {
    if (settings.stay != null) return { stay: STEPS[step(settings.stay)], old: false };
    const old = ["seconds", "changes", "grid"].some(k => settings[k] != null);
    const changes = count(old ? settings.changes : null, config.changes);
    const seconds = Number((old && settings.seconds) || config.seconds) || 5;
    const shown = old ? frames : (config.count ?? 2) * (config.rows ?? 1);
    return { stay: STEPS[step(seconds / share(shown, changes))], old };
  }

  function time(seconds) {
    if (seconds >= 60) return `${Number((seconds / 60).toFixed(1))} min`;
    return `${Number(seconds.toFixed(seconds < 10 ? 1 : 0))} s`;
  }

  function stayText(stay, frames, changes) {
    const real = between(stay, frames, changes) / share(frames, changes);
    return real > stay * 1.01 ? `at least ${time(real)}` : time(stay);
  }

  function changesText(stay, frames, changes) {
    return changes ? `${changes}, every ~${time(between(stay, frames, changes))}` : "All";
  }

  // An animation ends before the next change begins.
  const animation = (length, every) => Math.min(length, every * 0.9);
  function animationText(length, every) {
    const real = animation(length, every);
    return `${length.toFixed(1)} s${length - real > 0.05 ? `, limited to ${real.toFixed(1)} s` : ""}`;
  }

  return { STEPS, step, between, chosen, stayText, changesText, animation, animationText };
})();
