/* Manga Gallery FR - API client.
 * Authentication = Telegram initData sent to the backend, which verifies its signature.
 * Handles Render's cold start: timeouts, automatic retries with back-off and a "server is waking up" signal. */
(function () {
  "use strict";
  const cfg = window.NEXA_CONFIG;
  const BASE = cfg.apiUrl.replace(/\/+$/, "");
  const A = "nexa_access", R = "nexa_refresh";
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} },
    del: (k) => { try { sessionStorage.removeItem(k); } catch (_) {} },
  };

  class ApiError extends Error {
    constructor(message, status, code, data) { super(message); this.status = status; this.code = code; this.data = data || {}; }
  }
  const initData = () => (window.Telegram && Telegram.WebApp && Telegram.WebApp.initData) || "";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // "waking up" signal: shown when a request is slow or has to be retried
  let slow = 0;
  const wake = (on) => document.dispatchEvent(new CustomEvent("nexa:wake", { detail: on }));

  async function once(method, path, { params, body, token, keepalive, timeout = 25000 } = {}) {
    let url = BASE + "/" + path.replace(/^\/+/, "");
    if (params) {
      const q = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") q.set(k, v); });
      const s = q.toString();
      if (s) url += "?" + s;
    }
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal, keepalive: !!keepalive });
    } catch (_) {
      throw new ApiError("network", 0, "NETWORK");
    } finally { clearTimeout(timer); }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new ApiError((data && data.message) || res.statusText, res.status, data && data.code, data);
    return data;
  }

  /* ---- hors ligne : la dernière réponse connue de chaque page est gardée sur l'appareil, par compte Telegram. */
  let offline = false;
  const PREFIX = "nexa:api:";
  const tgUid = () => (window.Telegram && Telegram.WebApp && Telegram.WebApp.initDataUnsafe && Telegram.WebApp.initDataUnsafe.user && Telegram.WebApp.initDataUnsafe.user.id) || 0;
  const isDown = (e) => !!e && (e.code === "NETWORK" || (e.status >= 500 && !e.code));
  const cacheable = (p) => !/^\/?(auth|users|submissions\/moderators|system|settings)/.test(p);
  const cacheKey = (p, params) => `${PREFIX}${tgUid()}:${p}?${JSON.stringify(params || {})}`;
  function cacheKeys() { try { return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)); } catch (_) { return []; } }
  function cacheRead(key) { try { const c = JSON.parse(localStorage.getItem(key) || "null"); return c ? c.d : undefined; } catch (_) { return undefined; } }
  function cacheWrite(key, data) {
    try {
      const text = JSON.stringify({ t: Date.now(), d: data });
      if (text.length > 200000) return;
      const keys = cacheKeys();
      if (keys.length >= 80 && !keys.includes(key)) {
        const at = (k) => { try { return JSON.parse(localStorage.getItem(k)).t || 0; } catch (_) { return 0; } };
        keys.sort((a, b) => at(a) - at(b)).slice(0, 20).forEach((k) => localStorage.removeItem(k));
      }
      localStorage.setItem(key, text);
    } catch (_) { cacheKeys().forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} }); }
  }
  const wipeCache = () => cacheKeys().forEach((k) => { try { localStorage.removeItem(k); } catch (_) {} });

  async function raw(method, path, opts = {}) {
    const retries = opts.retries != null ? opts.retries : (method === "POST" ? 0 : 2);
    const quiet = !!opts.silent;   // appels d'arrière-plan (notes, progression…) : jamais de message « le serveur se réveille »
    let flagged = false;
    const t = quiet ? null : setTimeout(() => { flagged = true; slow++; wake(true); }, 3500);
    try {
      for (let i = 0; ; i++) {
        try { return await once(method, path, opts); }
        catch (e) {
          const transient = e.code === "NETWORK" || ([502, 503, 504].includes(e.status) && !e.code);
          if (!transient || i >= retries) throw e;
          if (!flagged && !quiet) { flagged = true; slow++; wake(true); }
          await sleep(1200 * (i + 1));
        }
      }
    } finally { clearTimeout(t); if (flagged && --slow <= 0) { slow = 0; wake(false); } }
  }

  /* ---- réveil du serveur en douce : un simple ping dès l'ouverture, puis toutes les 4 min tant que l'app est visible
   * (Render endort le serveur gratuit après ~15 min sans visite). Aucun message, aucune erreur affichée. */
  const HEALTH = BASE.replace(/\/api$/, "") + "/health";
  let lastPing = 0;
  function warm(force) {
    const now = Date.now();
    if (!force && now - lastPing < 3 * 60 * 1000) return;
    lastPing = now;
    try {
      const c = new AbortController();
      setTimeout(() => c.abort(), 60000);
      fetch(HEALTH, { method: "GET", cache: "no-store", signal: c.signal, keepalive: true }).catch(() => {});
    } catch (_) {}
  }
  warm(true);
  setInterval(() => { if (!document.hidden) warm(false); }, 4 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) warm(false); });

  /** Referral: ?ref=<id> (bot button) or startapp=ref_<id> (direct link). Only used by the server when the account is created. */
  function refCode() {
    try {
      const q = new URLSearchParams(location.search).get("ref");
      const sp = window.Telegram && Telegram.WebApp && Telegram.WebApp.initDataUnsafe && Telegram.WebApp.initDataUnsafe.start_param;
      const v = (q && /^\d{1,9}$/.test(q) ? "ref_" + q : "") || (sp && /^ref_\d{1,9}$/.test(sp) ? sp : "") || store.get("nexa_ref") || "";
      if (v) store.set("nexa_ref", v);
      return v;
    } catch (_) { return ""; }
  }

  let loginFlight = null;
  function login() {
    if (!loginFlight) {
      loginFlight = raw("POST", "/auth/telegram", { body: { init_data: initData(), ref: refCode() }, retries: 3, timeout: 35000, silent: true })
        .then((d) => { store.set(A, d.access_token); store.set(R, d.refresh_token); return d; })
        .finally(() => { loginFlight = null; });
    }
    return loginFlight;
  }

  let refreshFlight = null;
  function refresh() {
    const rt = store.get(R);
    if (!rt) return login();
    if (!refreshFlight) {
      refreshFlight = raw("POST", "/auth/refresh", { token: rt })
        .then((d) => { store.set(A, d.access_token); return d; })
        .catch((e) => (e.code === "NOT_MEMBER" ? Promise.reject(e) : login()))
        .finally(() => { refreshFlight = null; });
    }
    return refreshFlight;
  }

  async function request(method, path, opts = {}) {
    const key = method === "GET" && cacheable(path) ? cacheKey(path, opts.params) : null;
    if (offline) {   // pas d'attente inutile : on répond tout de suite avec ce que l'appareil connaît
      const saved = key ? cacheRead(key) : undefined;
      if (saved !== undefined) return saved;
      throw new ApiError("network", 0, "NETWORK");
    }
    const saved = key ? cacheRead(key) : undefined;
    if (saved !== undefined) {
      // Une copie existe sur l'appareil : appel silencieux (pas de bandeau) ; si le serveur met plus de 2,5 s (réveil), on affiche la copie
      // tout de suite et la réponse fraîche est rangée en arrière-plan pour la prochaine fois.
      const fresh = send(method, path, { ...opts, silent: true }).then((d) => { cacheWrite(key, d); return d; });
      const slowTimer = new Promise((r) => setTimeout(() => r(saved), 2500));
      try { return await Promise.race([fresh, slowTimer]); }
      catch (e) { if (isDown(e)) return saved; throw e; }
      finally { fresh.catch(() => {}); }
    }
    const data = await send(method, path, opts);
    if (key) cacheWrite(key, data);
    return data;
  }

  async function send(method, path, opts) {
    if (!store.get(A)) await login();
    try {
      return await raw(method, path, { ...opts, token: store.get(A) });
    } catch (e) {
      if (e.status === 401) {
        await refresh();
        return raw(method, path, { ...opts, token: store.get(A) });
      }
      throw e;
    }
  }

  /** multipart upload with progress (fetch cannot report upload progress). `form` is a FormData. */
  function upload(path, form, { onProgress, timeout = 180000 } = {}) {
    const send = (token) => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", BASE + "/" + path.replace(/^\/+/, ""));
      xhr.setRequestHeader("Accept", "application/json");
      if (token) xhr.setRequestHeader("Authorization", "Bearer " + token);
      xhr.timeout = timeout;
      if (onProgress && xhr.upload) xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch (_) {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(data || {});
        else reject(new ApiError((data && data.message) || xhr.statusText || "error", xhr.status, data && data.code, data));
      };
      xhr.onerror = xhr.ontimeout = () => reject(new ApiError("network", 0, "NETWORK"));
      xhr.send(form);
    });
    return (async () => {
      if (!store.get(A)) await login();
      try { return await send(store.get(A)); }
      catch (e) { if (e.status === 401) { await refresh(); return send(store.get(A)); } throw e; }
    })();
  }

  window.Api = {
    ApiError, initData, login, upload, isDown, wipeCache, warm,
    setOffline: (v) => { offline = !!v; }, isOffline: () => offline,
    config: () => raw("GET", "/config"),
    me: () => request("GET", "/auth/me"),
    get: (p, params, o) => request("GET", p, { ...o, params }),
    post: (p, body, o) => request("POST", p, { ...o, body: body || {} }),
    put: (p, body, o) => request("PUT", p, { ...o, body: body || {} }),
    patch: (p, body, o) => request("PATCH", p, { ...o, body: body || {} }),
    del: (p, o) => request("DELETE", p, o),
    clear: () => { store.del(A); store.del(R); },
  };
})();
