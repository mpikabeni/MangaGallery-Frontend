/* Manga Gallery FR - shared UI helpers. Everything is built with DOM calls / textContent (never innerHTML with data). */
(function () {
  "use strict";
  const cfg = window.NEXA_CONFIG;
  const tg = window.Telegram && Telegram.WebApp;
  const T = (k, v) => I18n.t(k, v);
  const API_ORIGIN = new URL(cfg.apiUrl).origin;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const icon = (n, c) => Icons.icon(n, c);

  function safeImg(u) {
    if (typeof u !== "string" || !u) return null;
    if (u.startsWith("/") && !u.startsWith("//")) return API_ORIGIN + u;
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : null;
  }
  function haptic(kind) {
    const hf = tg && tg.HapticFeedback;
    if (!hf) return;
    try {
      if (["success", "error", "warning"].includes(kind)) hf.notificationOccurred(kind);
      else if (kind === "select") hf.selectionChanged();
      else hf.impactOccurred(kind || "light");
    } catch (_) {}
  }
  let toastTimer;
  function toast(msg) {
    let el = document.querySelector(".toast");
    if (!el) { el = h("div", { class: "toast", role: "status" }); document.body.append(el); }
    el.textContent = msg;
    requestAnimationFrame(() => el.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }
  const askConfirm = (msg) => new Promise((res) => (tg && tg.showConfirm ? tg.showConfirm(msg, res) : res(window.confirm(msg))));
  function openLink(url) {
    if (tg && /^https:\/\/t\.me\//i.test(url) && tg.openTelegramLink) tg.openTelegramLink(url);
    else if (tg && tg.openLink) tg.openLink(url);
    else window.open(url, "_blank", "noopener");
  }
  function timeAgo(iso) {
    if (!iso) return "";
    const d = new Date(iso + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? "" : "Z"));
    if (isNaN(d)) return "";
    const s = Math.round((d - Date.now()) / 1000), abs = Math.abs(s);
    const rtf = new Intl.RelativeTimeFormat(I18n.lang(), { numeric: "auto" });
    if (abs < 45) return T("just_now");
    if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
    if (abs < 2592000) return rtf.format(Math.round(s / 86400), "day");
    return rtf.format(Math.round(s / 2592000), "month");
  }
  const isRecent = (iso, days = 3) => { const d = new Date(iso + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso || "") ? "" : "Z")); return !isNaN(d) && Date.now() - d < days * 864e5; };
  const num = (n) => String(Number(n));
  const initials = (s) => (String(s || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") || "?").toUpperCase();
  const gradient = (seed) => { const a = (Number(seed) * 47) % 360; return `linear-gradient(135deg, hsl(${a} 70% 45%), hsl(${(a + 55) % 360} 75% 38%))`; };
  const statusTag = (s) => ({ ongoing: "status_ongoing", completed: "status_completed", paused: "status_paused", hiatus: "status_hiatus", cancelled: "status_cancelled" }[s] ? T({ ongoing: "status_ongoing", completed: "status_completed", paused: "status_paused", hiatus: "status_hiatus", cancelled: "status_cancelled" }[s]) : "");
  const throttle = (fn, ms) => { let last = 0, t; return (...a) => { const now = Date.now(); clearTimeout(t); if (now - last >= ms) { last = now; fn(...a); } else t = setTimeout(() => { last = Date.now(); fn(...a); }, ms - (now - last)); }; };

  /** Image that fades in, falls back to a coloured placeholder if it cannot load. */
  function lazyImg(url, cls, extra) {
    const img = h("img", { src: url, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer", ...(extra || {}) });
    if (cls) img.className = cls;
    img.addEventListener("load", () => img.classList.add("loaded"));
    requestAnimationFrame(() => { if (img.complete && img.naturalWidth) img.classList.add("loaded"); });
    return img;
  }
  function cover(m, badge) {
    const url = safeImg(m && m.cover_url);
    const box = h("div", { class: "cover" });
    const ph = h("div", { class: "ph", text: initials(m && m.title) });
    ph.style.background = gradient((m && m.id) || 1);
    box.append(ph);
    if (url) {
      const img = lazyImg(url);
      img.addEventListener("error", () => img.remove());
      box.append(img);
    }
    box.append(h("span", { class: "shine" }));
    if (badge) box.append(h("span", { class: "badge", text: badge }));
    if (m && m.rating_count > 0 && m.rating_avg != null) box.append(h("span", { class: "rate-chip" }, icon("star", "fill"), fmtRate(m.rating_avg)));
    return box;
  }
  function mangaCard(m, opts = {}) {
    const sub = opts.sub !== undefined ? opts.sub : (m.chapters_count ? `${m.chapters_count} ${T("chapters").toLowerCase()}` : "");
    const a = h("a", { class: "mcard reveal", href: `#/manga/${m.id}` },
      h("div", { class: "tilt" }, cover(m, opts.badge || (m.coming_soon ? T("soon") : m.section === "sainte_culture" ? T("adult_badge") : null))),
      h("div", { class: "t", text: m.title }),
      sub ? h("div", { class: "s", text: sub }) : null,
      opts.progress != null ? h("div", { class: "progress" }, h("i", { style: `width:${Math.max(4, Math.min(100, opts.progress))}%` })) : null);
    if (opts.delay != null) a.style.setProperty("--d", opts.delay);
    FX.tilt(a);
    return a;
  }
  function avatar(user) {
    const url = safeImg(user && user.photo_url);
    const a = h("span", { class: "avatar" });
    a.textContent = initials(user && user.name);
    if (url) {
      const img = h("img", { src: url, alt: "", referrerpolicy: "no-referrer" });
      img.addEventListener("load", () => { a.textContent = ""; a.append(img); });
    }
    return a;
  }
  const empty = (ic, title, body, action) => h("div", { class: "empty" }, h("div", { class: "art" }, icon(ic)), h("b", { text: title }), body ? h("p", { text: body }) : null, action || null);
  const skel = (n, hgt) => Array.from({ length: n }, () => { const s = h("div", { class: "skel" }); s.style.height = hgt + "px"; return s; });

  /* ---- referral: every member has a personal link. A new account created through it counts as one invited person. */
  let botName = (cfg.botUsername || "").replace(/^@/, "");
  let infoCache = null;
  /** Referral progress + rights of the signed-in member (cached 20 s). */
  async function creatorInfo(force) {
    if (force || !infoCache || Date.now() - infoCache.at > 20000) infoCache = { at: Date.now(), data: await Api.get("/submissions/me") };
    return infoCache.data;
  }
  const dropInfo = () => { infoCache = null; };
  async function myLink() {
    try { const d = await creatorInfo(); if (d && d.link) return d.link; } catch (_) { /* fall back below */ }
    if (!botName) { try { const c = await Api.config(); botName = (c && c.bot_username) || ""; } catch (_) { /* channel fallback */ } }
    const u = window.Nexa && Nexa.shell && Nexa.shell.state.user;
    return botName && u ? `https://t.me/${botName}?start=ref_${u.id}` : null;
  }
  async function invite() {
    const link = (await myLink()) || cfg.channelUrl;
    haptic("light");
    openLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(T("invite_text"))}`);
  }
  async function copyLink() {
    const link = await myLink();
    if (!link) return toast(T("no_link"));
    let ok = false;
    try { await navigator.clipboard.writeText(link); ok = true; } catch (_) {
      const ta = h("textarea", { style: "position:fixed;opacity:0;left:-999px" }); ta.value = link; document.body.append(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (_) { /* nothing more to try */ } ta.remove();
    }
    haptic(ok ? "success" : "error"); toast(ok ? T("link_copied") : link);
  }
  const inviteCard = () => h("section", { class: "section reveal" }, h("div", { class: "invite-card" },
    h("span", { class: "inv-ico" }, icon("users")),
    h("div", { class: "inv-txt" }, h("b", { text: T("invite_title") }), h("span", { text: T("invite_body") })),
    h("button", { class: "btn btn-primary btn-sm", type: "button", onclick: invite }, icon("send"), T("invite_btn"))));

  /** Circular progress (done / total) drawn with SVG. */
  function ring(done, total, size = 64) {
    const NS = "http://www.w3.org/2000/svg", r = 26, c = 2 * Math.PI * r, k = total > 0 ? Math.max(0, Math.min(1, done / total)) : 1;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 64 64"); svg.setAttribute("width", size); svg.setAttribute("height", size); svg.setAttribute("class", "ring-svg");
    const mk = (cls, extra) => { const e = document.createElementNS(NS, "circle"); e.setAttribute("cx", 32); e.setAttribute("cy", 32); e.setAttribute("r", r); e.setAttribute("class", cls); Object.entries(extra || {}).forEach(([a, b]) => e.setAttribute(a, b)); return e; };
    svg.append(mk("trk"), mk("bar", { "stroke-dasharray": c.toFixed(1), "stroke-dashoffset": (c * (1 - k)).toFixed(1), transform: "rotate(-90 32 32)" }));
    const wrap = h("span", { class: "ring" }, svg, h("b", { text: total > 0 ? `${Math.min(done, total)}` : "✓" }));
    wrap.style.setProperty("--sz", size + "px");
    return wrap;
  }

  /* ---- ratings (1-5 stars) */
  const fmtRate = (v) => (v == null || isNaN(Number(v)) ? "—" : Number(v).toFixed(1));

  /** Five tappable stars. `.set(n)` repaints them. */
  function starPicker(value, onPick) {
    const wrap = h("div", { class: "stars", role: "radiogroup", "aria-label": T("rating_title") });
    const btns = [1, 2, 3, 4, 5].map((n) => h("button", { type: "button", class: "star", role: "radio", "aria-label": `${n}/5`, onclick: () => onPick(n) }, icon("star")));
    wrap.set = (v) => btns.forEach((b, i) => { const on = i < (v || 0); b.classList.toggle("on", on); b.firstChild.classList.toggle("fill", on); });
    wrap.append(...btns);
    wrap.set(value);
    return wrap;
  }

  /** "Rate this title" box. Used at the end of a chapter (reader) and on the title page.
   *  `initial` = the rating summary already sent by the API (otherwise call `.load()`); `onChange(summary)` after each vote. */
  function rateWidget(manga, opts = {}) {
    let st = opts.initial || null, loading = false;
    let server = st;                  // dernier état confirmé par le serveur (pour revenir en arrière en cas de vrai refus)
    const title = h("b"), sub = h("span");
    const clear = h("button", { class: "link hidden", type: "button", text: T("rating_remove") });

    /** The summary as it will be once the server has saved `score` (null = vote removed). */
    function predict(prev, score) {
      if (!prev || prev.count == null) return { ...prev, mine: score };     // summary not loaded yet: only show my stars
      const old = prev.mine || 0, dist = { ...(prev.distribution || {}) };
      if (old && dist[old]) dist[old]--;
      if (score) dist[score] = (dist[score] || 0) + 1;
      const count = prev.count - (old ? 1 : 0) + (score ? 1 : 0);
      const total = prev.distribution
        ? Object.entries(dist).reduce((t, [k, n]) => t + Number(k) * n, 0)
        : (prev.average || 0) * prev.count - old + (score || 0);
      return { ...prev, mine: score, count, distribution: dist, average: count ? Math.round((total / count) * 10) / 10 : null };
    }
    function show(next) {
      st = next; paint();
      if (opts.onChange && st && st.count != null) opts.onChange(st);
    }
    // Une note donnée plus tôt et pas encore confirmée par le serveur reste visible (copie du cache ou page rouverte).
    const waiting = () => (window.Store ? Store.pendingRating(manga.id) : undefined);
    if (waiting() !== undefined) st = predict(st, waiting());

    /** La note s'affiche et se range sur l'appareil tout de suite ; l'envoi se fait en arrière-plan, sans message, et recommence tout seul. */
    function vote(score) {
      if (score === ((st && st.mine) || null)) return;
      show(predict(st, score));
      toast(T(score ? "rating_thanks" : "rating_removed"));
      if (window.Store) Store.rate(manga.id, score);
    }
    // Réponse du serveur (parfois bien plus tard) : vrais chiffres, ou retour en arrière si la note est refusée (ex. titre pas encore lu).
    const off = window.Store ? Store.onRateSettled((id, summary, refused) => {
      if (id !== Number(manga.id)) return;
      if (!el.isConnected) { off(); return; }
      if (refused) {
        show(server || { ...st, mine: null });
        haptic("error");
        toast(refused.code === "NOT_READ" ? T("rating_need_read") : (refused.status === 429 && refused.message) || T("rating_error"));
      } else if (summary && waiting() === undefined) { server = summary; show(summary); }
    }) : function () {};
    const picker = starPicker(0, (n) => { haptic("select"); vote(n); });
    clear.addEventListener("click", () => { haptic("select"); vote(null); });
    const el = h("div", { class: "rate-box" + (opts.compact ? " compact" : "") }, h("div", { class: "rate-txt" }, title, sub), picker, clear);
    function paint() {
      const mine = st && st.mine;
      picker.set(mine || 0);
      title.textContent = mine ? T("rating_yours", { n: mine }) : T("rating_title");
      sub.textContent = st && st.count ? T("rating_summary", { avg: fmtRate(st.average), n: st.count }) : T(st && st.can_rate === false ? "rating_locked" : "rating_none");
      if (st && st.count && st.can_rate === false && !mine) sub.textContent += " · " + T("rating_locked");
      clear.classList.toggle("hidden", !mine);
    }
    el.load = async () => {
      if ((st && st.count != null) || loading) return;
      loading = true;
      try {
        const got = await Api.get(`/ratings/manga/${manga.id}`);
        server = got;
        const p = waiting();
        st = p !== undefined ? predict(got, p) : (st && st.mine !== undefined && st.mine !== got.mine && st.mine ? predict(got, st.mine) : got);   // un vote fait entre-temps n'est jamais écrasé
      } catch (_) { /* the box still works */ }
      loading = false; paint();
    };
    paint();
    return el;
  }

  /** Bottom sheet with spring animation. Returns { close }. */
  function sheet(title, content) {
    const bg = h("div", { class: "sheet-bg" });
    const el = h("div", { class: "sheet", role: "dialog" }, h("div", { class: "grab" }), title ? h("h3", { text: title }) : null, content);
    document.body.append(bg, el);
    requestAnimationFrame(() => { bg.classList.add("show"); el.classList.add("show"); });
    const close = () => { bg.classList.remove("show"); el.classList.remove("show"); setTimeout(() => { bg.remove(); el.remove(); }, 450); };
    bg.addEventListener("click", close);
    let y0 = null;
    el.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener("touchmove", (e) => { if (y0 != null && e.touches[0].clientY - y0 > 0) el.style.transform = `translate(-50%, ${e.touches[0].clientY - y0}px)`; }, { passive: true });
    el.addEventListener("touchend", (e) => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; el.style.transform = ""; if (dy > 90) close(); }, { passive: true });
    return { close, el };
  }

  /** Segmented control with a sliding thumb. */
  function segmented(options, current, onPick) {
    const wrap = h("div", { class: "seg" });
    wrap.style.setProperty("--n", options.length);
    const thumb = h("span", { class: "thumb" });
    const btns = options.map(([id, label]) => h("button", { type: "button", text: label, onclick: () => { haptic("select"); set(id); onPick(id); } }));
    function set(id) {
      const k = Math.max(0, options.findIndex(([x]) => x === id));
      wrap.style.setProperty("--k", k);
      btns.forEach((b, i) => b.classList.toggle("on", i === k));
    }
    wrap.append(thumb, ...btns);
    set(current);
    wrap.setValue = set;
    return wrap;
  }

  window.UI = { h, icon, T, tg, safeImg, haptic, toast, askConfirm, openLink, timeAgo, isRecent, num, initials, gradient, statusTag,
    throttle, lazyImg, cover, mangaCard, avatar, empty, skel, sheet, segmented, fmtRate, starPicker, rateWidget, invite, inviteCard, creatorInfo, dropInfo, myLink, copyLink, ring };
})();
