/* Manga Gallery FR - library store. The BACKEND is the source of truth (favorites, reading progress, preferences);
 * a per-user local cache only makes the first paint instant and covers short network failures. */
(function () {
  "use strict";
  const S = { uid: 0, favs: new Map(), hist: [], prefs: {}, summary: null, loaded: false };
  const ckey = () => `nexa:cache:u${S.uid}`;
  const sleepless = (fn) => { try { fn(); } catch (_) {} };

  function cacheSave() {
    sleepless(() => localStorage.setItem(ckey(), JSON.stringify({ favs: [...S.favs.values()], hist: S.hist, prefs: S.prefs, summary: S.summary })));
  }
  function cacheLoad() {
    sleepless(() => {
      const c = JSON.parse(localStorage.getItem(ckey()) || "null");
      if (!c) return;
      S.favs = new Map((c.favs || []).map((m) => [m.id, m]));
      S.hist = c.hist || []; S.prefs = c.prefs || {}; S.summary = c.summary || null;
    });
  }

  function applyPrefs(prefs) {
    S.prefs = prefs || {};
    if (S.prefs.language && S.prefs.language !== I18n.pref()) I18n.setQuiet(S.prefs.language);
    // A theme picked on this device (in the app or in the admin) that the server has not received yet must not be overwritten by the older server copy.
    if (S.prefs.theme && S.prefs.theme !== Theme.pref() && !Theme.isDirty()) Theme.setQuiet(S.prefs.theme);
  }

  async function load(user) {
    S.uid = user.id;
    cacheLoad();
    applyPrefs(S.prefs);
    const [f, h, p, s] = await Promise.allSettled([Api.get("/library/favorites"), Api.get("/library/history"), Api.get("/library/prefs"), Api.get("/library/summary")]);
    if (f.status === "fulfilled") S.favs = new Map((f.value.items || []).map((m) => [m.id, m]));
    if (h.status === "fulfilled") S.hist = h.value.items || [];
    if (s.status === "fulfilled") S.summary = s.value;
    if (p.status === "fulfilled") {
      const server = p.value.prefs || {};
      if (!Object.keys(server).length) { // first sign-in with the new backend: push what this device had
        const local = { language: I18n.pref(), theme: Theme.pref() };
        savePrefs(local);
      } else {
        applyPrefs(server);
        if (Theme.isDirty()) savePrefs({ theme: Theme.pref() });   // local choice not synced yet: send it now
      }
    }
    S.loaded = true;
    cacheSave();
    retryRatings();   // notes données hors ligne ou pendant que le serveur dormait
    return S;
  }

  // ---- favorites
  const isFav = (id) => S.favs.has(Number(id));
  const favList = () => [...S.favs.values()];
  async function toggleFav(manga) {
    const id = Number(manga.id), had = S.favs.has(id);
    if (had) S.favs.delete(id); else S.favs.set(id, { id, title: manga.title, cover_url: manga.cover_url, chapters_count: manga.chapters_count });
    try {
      if (had) await Api.del(`/library/favorites/${id}`, { silent: true }); else await Api.put(`/library/favorites/${id}`, {}, { silent: true });
      if (S.summary) S.summary.favorites = S.favs.size;
      cacheSave();
      return !had;
    } catch (e) {
      if (had) S.favs.set(id, manga); else S.favs.delete(id);   // revert the optimistic change
      throw e;
    }
  }
  async function clearFavorites() { await Api.del("/library/favorites"); S.favs.clear(); if (S.summary) S.summary.favorites = 0; cacheSave(); }

  // ---- history / progress
  const histList = () => [...S.hist].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const entry = (mangaId) => S.hist.find((e) => e.manga.id === Number(mangaId)) || null;
  let pending = null, timer = null;
  function queueProgress(manga, chapter, page, total) {
    let e = entry(manga.id);
    if (!e) { e = { manga: { id: manga.id, title: manga.title, cover_url: manga.cover_url || null }, read: [] }; S.hist.unshift(e); }
    if (total && page >= total && !e.read.includes(chapter.id)) e.read.push(chapter.id);
    Object.assign(e, { chapter_id: chapter.id, number: chapter.number, page, total, updated_at: new Date().toISOString().replace("Z", "") });
    pending = { manga_id: manga.id, chapter_id: chapter.id, page, total };
    clearTimeout(timer);
    timer = setTimeout(flush, 1800);
  }
  async function flush(keepalive) {
    clearTimeout(timer);
    if (!pending) return;
    const body = pending; pending = null;
    try { await Api.put("/library/progress", body, { keepalive: !!keepalive, silent: true, retries: 4 }); cacheSave(); }
    catch (_) { pending = pending || body; }   // retried by the next save
  }
  async function removeHistory(mangaId) { S.hist = S.hist.filter((e) => e.manga.id !== Number(mangaId)); cacheSave(); await Api.del(`/library/history/${mangaId}`); }
  async function clearHistory() { await Api.del("/library/history"); S.hist = []; cacheSave(); }
  async function refreshSummary() {
    try { S.summary = await Api.get("/library/summary"); cacheSave(); } catch (_) { /* keep cache */ }
    return S.summary || { favorites: S.favs.size, mangas_started: S.hist.length, chapters_read: S.hist.reduce((n, e) => n + (e.read || []).length, 0) };
  }


  // ---- notes (1-5 étoiles) : jamais d'attente du serveur
  // La note est appliquée tout de suite à l'écran et rangée dans une file d'attente sur l'appareil (localStorage, par compte).
  // L'envoi se fait en arrière-plan, en silence, et recommence tout seul (serveur qui dort, réseau coupé, appli fermée puis rouverte)
  // jusqu'à ce que le serveur confirme. Seul un vrai refus (ex. titre pas encore lu) annule la note.
  const okey = () => `nexa:outbox:u${S.uid}`;
  let box = {}, boxUid = null, boxBusy = false, boxTimer = null, boxFails = 0;
  const boxLoad = () => {
    if (boxUid === S.uid) return;
    boxUid = S.uid;
    try { box = JSON.parse(localStorage.getItem(okey()) || "{}") || {}; } catch (_) { box = {}; }
  };
  const boxSave = () => { try { if (Object.keys(box).length) localStorage.setItem(okey(), JSON.stringify(box)); else localStorage.removeItem(okey()); } catch (_) {} };
  /** Note en attente d'envoi pour ce titre : 1-5, null = retrait, undefined = rien. */
  const pendingRating = (mangaId) => { boxLoad(); const v = box[Number(mangaId)]; return v ? v.score : undefined; };
  const rateListeners = new Set();
  const onRateSettled = (fn) => { rateListeners.add(fn); return () => rateListeners.delete(fn); };

  function rate(mangaId, score) {
    boxLoad();
    box[Number(mangaId)] = { score: score || null, at: Date.now() };   // la dernière décision remplace la précédente
    boxSave();
    boxFails = 0;
    return drain();
  }

  async function drain() {
    boxLoad();
    if (boxBusy) return;
    boxBusy = true; clearTimeout(boxTimer);
    try {
      for (;;) {
        const id = Object.keys(box)[0];
        if (id === undefined) break;
        const sent = box[id];
        let summary = null, refused = null;
        try {
          if (sent.score) await flush();    // la progression « chapitre terminé » doit arriver avant la note
          const opts = { silent: true, keepalive: true, retries: 4 };
          summary = sent.score ? await Api.put(`/ratings/manga/${id}`, { score: sent.score }, opts) : await Api.del(`/ratings/manga/${id}`, opts);
        } catch (e) {
          // serveur endormi, réseau coupé, surcharge : on garde la note et on réessaie, sans rien dire à l'utilisateur
          const progressMissing = e.code === "NOT_READ" && !!pending;   // la progression n'est pas encore arrivée : ce n'est pas un vrai refus
          const transient = progressMissing || !e.status || e.code === "NETWORK" || e.status >= 500 || e.status === 401 || e.status === 429;
          if (transient) {
            boxFails++;
            boxTimer = setTimeout(drain, Math.min(60000, 3000 * Math.pow(2, Math.min(boxFails, 5))));
            return;
          }
          refused = e;
        }
        if (box[id] && box[id].at !== sent.at) continue;   // un choix plus récent est arrivé pendant l'envoi : on l'envoie à la place
        delete box[id]; boxSave(); boxFails = 0;
        rateListeners.forEach((fn) => { try { fn(Number(id), summary, refused); } catch (_) {} });
      }
    } finally { boxBusy = false; }
  }
  const retryRatings = () => { boxLoad(); if (Object.keys(box).length && !boxBusy) { boxFails = 0; drain(); } };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) retryRatings(); });
  addEventListener("online", retryRatings);

  // ---- preferences (language / theme / reader mode), synced
  let prefTimer, prefPending = false;
  async function sendPrefs(keepalive) {
    clearTimeout(prefTimer);
    if (!prefPending) return;
    prefPending = false;
    const sent = { ...S.prefs };
    try {
      await Api.put("/library/prefs", sent, { keepalive: !!keepalive, silent: true, retries: 4 });
      if (sent.theme === Theme.pref()) Theme.markSynced();
    } catch (_) { prefPending = true; }   // stays "dirty": retried by the next save or at the next launch
  }
  function savePrefs(partial) {
    S.prefs = { ...S.prefs, ...partial };
    cacheSave();
    prefPending = true;
    clearTimeout(prefTimer);
    prefTimer = setTimeout(() => sendPrefs(false), 500);
  }

  // leaving the page within 500 ms of a choice must not lose it
  document.addEventListener("visibilitychange", () => { if (document.hidden) { flush(true); sendPrefs(true); } });
  addEventListener("pagehide", () => { flush(true); sendPrefs(true); });

  window.Store = { S, load, isFav, favList, toggleFav, clearFavorites, histList, entry, queueProgress, flush, removeHistory, clearHistory,
    refreshSummary, savePrefs, prefs: () => S.prefs, rate, pendingRating, onRateSettled, retryRatings };
})();
