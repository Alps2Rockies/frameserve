// The steps of the Ken Burns slider, from 0.
const KEN_BURNS = ["off", "subtle", "medium", "strong", "extreme"];
const kenBurnsName = (step) => KEN_BURNS[step][0].toUpperCase() + KEN_BURNS[step].slice(1);

// Shared by the slideshow and the settings page. The server keeps each
// device's settings; the browser only remembers which device it is.
const Devices = (() => {
  const ID_KEY = "frameserve.device"; // the old app name: changing it would lose each screen's settings

  async function request(url, options) {
    const res = await fetch(url, { cache: "no-store", ...options });
    if (!res.ok) {
      const error = new Error((await res.text()).trim());
      error.status = res.status;
      throw error;
    }
    return res.status === 204 ? null : res.json();
  }

  const post = (url, body) => request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return {
    ID_KEY,
    myId() {
      try { return localStorage.getItem(ID_KEY) || ""; } catch { return ""; }
    },
    setMyId(id) {
      try { localStorage.setItem(ID_KEY, id); } catch {} // blocked: a new device each visit
    },
    list: () => request("/api/devices"),
    // screen: this browser's size, given only by the slideshow itself
    get: (id, screen) => request(`/api/device?id=${encodeURIComponent(id)}${screen ? `&seen=1&screen=${screen}` : ""}`),
    register: (body) => post("/api/device/register", body),
    change: (body) => post("/api/device", body),
    remove: (id) => request(`/api/device?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
})();
