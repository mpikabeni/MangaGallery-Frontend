/* Manga Gallery FR - shell: boot, channel gate, hash router, persistent floating nav, pull-to-refresh. */
(function () {
  "use strict";
  const { h, icon, T, tg, haptic, toast, openLink, empty } = UI;
  const cfg = window.NEXA_CONFIG;
  const $root = document.getElementById("app");
  const state = { user: null, unread: 0 };
  try { state.brand = localStorage.getItem("nexa:brand") || ""; } catch (_) {}
  let cleanups = [];
  const onLeave = (fn) => cleanups.push(fn);

  /* ------------------------------------------------------------------ persistent nav with sliding indicator */
  const TABS = [["home", "#/", "home", "nav_home"], ["browse", "#/browse", "search", "nav_browse"], ["library", "#/library", "library", "nav_library"], ["settings", "#/settings", "user", "nav_settings"]];
  const ind = h("span", { class: "nav-ind" });
  const navItems = TABS.map(([id, href, ic, label]) => { const s = h("span"); return { id, label, s, a: h("a", { href, "aria-label": T(label) }, icon(ic), s) }; });
  const nav = h("nav", { class: "nav off" }, ind, ...navItems.map((n) => n.a));
  document.body.append(nav);
  const Nav = {
    show(tab) {
      nav.classList.remove("off");
      navItems.forEach((n) => { n.s.textContent = T(n.label); n.a.setAttribute("aria-label", T(n.label)); n.a.classList.toggle("active", n.id === tab); });
      const k = TABS.findIndex((t) => t[0] === tab);
      ind.style.opacity = k < 0 ? "0" : "1";
      if (k >= 0) ind.style.transform = `translateX(${k * 100}%)`;
    },
    hide() { nav.classList.add("off"); },
  };
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) haptic("select"); });

  /* ------------------------------------------------------------------ shell helpers used by the views */
  function page({ title, back, right, body, brand }) {
    const bell = () => h("a", { class: "icon-btn" + (state.unread > 0 ? " ring" : ""), href: "#/notifications", "aria-label": T("notif_title") }, icon("bell"), state.unread > 0 ? h("span", { class: "dot" }) : null);
    const top = h("header", { class: "topbar" },
      back ? h("button", { class: "icon-btn", type: "button", "aria-label": T("reader_back"), onclick: () => { if (typeof Nexa.beforeBack === "function" && Nexa.beforeBack()) return; goBack(typeof back === "string" ? back : null); } }, icon("back")) : null,
      brand ? h("div", { class: "brand" }, h("img", { src: "assets/logo-v2-192.png", alt: "" }), h("div", {}, h("b", { text: state.brand || "Manga Gallery FR" })))
            : h("h1", { text: title }),
      right === "bell" ? bell() : right || null);
    return [top, h("main", {}, body)];
  }
  function render(nodes, opts = {}) {
    $root.replaceChildren(...[].concat(nodes));
    const main = $root.querySelector("main");
    if (main) main.classList.add("view");
    if (opts.hideNav) Nav.hide(); else Nav.show(opts.tab || null);
    FX.setRefresh(opts.refresh);
    FX.reveal($root);
    onScroll();
  }
  const onScroll = () => { const bar = $root.querySelector(".topbar"); if (bar) bar.classList.toggle("scrolled", window.scrollY > 4); };
  window.addEventListener("scroll", onScroll, { passive: true });
  /* ---- navigation stack: the back buttons never depend on history.length (unreliable inside Telegram) and never loop. */
  const stack = [];
  let skipTrack = false;
  const hashPath = (hsh) => (hsh || "#/").replace(/^#/, "").split("?")[0] || "/";
  const here = () => (location.hash && !location.hash.startsWith("#tgWebApp") ? location.hash : "#/");
  function track() {
    const cur = here();
    if (ROOTS.has(hashPath(cur))) { stack.length = 0; stack.push(cur); return; }       // a tab is a fresh start
    if (stack[stack.length - 1] !== cur) stack.push(cur);
    if (stack.length > 40) stack.shift();
  }
  const _replaceState = history.replaceState.bind(history);
  history.replaceState = function (st, t, url) {                                         // filters / period changed the URL: keep the stack in sync
    _replaceState(st, t, url);
    if (typeof url === "string" && url.startsWith("#") && stack.length) stack[stack.length - 1] = url;
  };
  const go = (hash) => { location.hash = hash; };
  /** Leave the current page for `target` WITHOUT adding a history entry (the current page is replaced in the stack). */
  function replaceRoute(target) {
    if (stack.length) stack[stack.length - 1] = target; else stack.push(target);
    if (here() === target) return navigate();
    skipTrack = true;
    location.replace(target);
  }
  /** Back: to the previous page of the stack; `fallback` when there is none. With `strict`, the previous page must be `fallback`. */
  function goBack(fallback, strict) {
    if (strict && fallback) {                                  // the target is somewhere below in the stack: drop everything above it
      const at = stack.lastIndexOf(fallback);
      if (at >= 0 && at < stack.length - 1) { stack.length = at + 1; skipTrack = true; location.replace(fallback); return; }
    }
    const prev = stack.length > 1 ? stack[stack.length - 2] : null;
    if (prev && (!strict || prev === fallback)) {
      stack.pop();
      if (here() === prev) return navigate();
      skipTrack = true;
      location.replace(prev);
      return;
    }
    replaceRoute(fallback || "#/");
  }
  function onHash() { if (skipTrack) skipTrack = false; else track(); navigate(); }
  Nexa.shell = { state, page, render, go, goBack, replaceRoute, onLeave, navigate: () => navigate(), onHash, track };

  /* ------------------------------------------------------------------ screens: gate / errors */
  function screen(opts) {
    Nav.hide(); FX.setRefresh(null);
    $root.replaceChildren(h("div", { class: "screen" },
      h("img", { class: "logo", src: "assets/logo-v2.png", alt: "Manga Gallery" }),
      opts.spinner ? h("div", { class: "spinner" }) : null,
      opts.title ? h("h1", { text: opts.title }) : null,
      opts.body ? h("p", { text: opts.body }) : null,
      opts.buttons ? h("div", { class: "btns" }, opts.buttons.map((b) => h("button", { class: "btn " + (b.cls || ""), type: "button", onclick: b.onClick }, b.icon ? icon(b.icon) : null, b.label))) : null));
  }
  function showGate(info) {
    const channel = (info && info.channel) || cfg.channel, url = (info && info.channel_url) || cfg.channelUrl;
    screen({
      title: T("gate_title"), body: T("gate_body", { channel }),
      buttons: [
        { label: T("join_channel", { channel }), cls: "btn-primary", icon: "send", onClick: () => { haptic("light"); openLink(url); } },
        { label: T("i_joined"), icon: "check", onClick: async (ev) => {
            const btn = ev.currentTarget; btn.setAttribute("disabled", "");
            try { await authenticate(); haptic("success"); await afterAuth(); }
            catch (e) { btn.removeAttribute("disabled"); if (e.code === "NOT_MEMBER") { haptic("error"); toast(T("not_joined_yet")); } else authError(e); }
          } },
      ],
    });
  }
  function authError(e) {
    endSplash();
    if (e && ["NOT_MEMBER", "ACCOUNT_DISABLED", "REGISTRATION_CLOSED", "INVALID_INIT_DATA"].includes(e.code)) {
      Api.wipeCache();
      try { localStorage.removeItem(userKey()); } catch (_) {}
    }
    const retry = { label: T("retry"), cls: "btn-primary", icon: "refresh", onClick: boot };
    switch (e && e.code) {
      case "NOT_MEMBER": return showGate(e.data);
      case "MAINTENANCE": return screen({ title: T("maint_title"), body: (e.data && e.data.maintenance_message) || T("maint_body"), buttons: [retry] });
      case "REGISTRATION_CLOSED": return screen({ title: T("closed_title"), body: T("closed_body") });
      case "ACCOUNT_DISABLED": return screen({ title: T("disabled_title"), body: T("disabled_body") });
      case "INVALID_INIT_DATA": return screen({ title: T("tg_only_title"), body: T("tg_only_body") });
      case "CHANNEL_CHECK_FAILED": return screen({ title: T("check_title"), body: T("check_body"), buttons: [retry] });
      case "RATE_LIMITED": return screen({ title: T("rate_title"), body: T("rate_body"), buttons: [retry] });
      case "NETWORK": return screen({ title: T("net_title"), body: T("net_body"), buttons: [retry] });
      default: return screen({ title: T("error_title"), body: T("error_body"), buttons: [retry] });
    }
  }
  const tgUser = () => (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || {};
  const userKey = () => "nexa:user:" + (tgUser().id || 0);
  function savedUser() {
    try { const u = JSON.parse(localStorage.getItem(userKey()) || "null"); if (u) return u; } catch (_) {}
    const t = tgUser();   // jamais connecté sur cet appareil : profil d'invité à partir de Telegram
    return { id: 0, name: [t.first_name, t.last_name].filter(Boolean).join(" ") || t.username || "Invité", username: t.username || null, photo_url: t.photo_url || null };
  }
  async function authenticate() {
    const d = await Api.login(); state.user = d.user;
    try { localStorage.setItem(userKey(), JSON.stringify(d.user)); } catch (_) {}
    return d;
  }

  /* ------------------------------------------------------------------ mode hors ligne */
  let offEl = null;
  function offlineBanner(on) {
    if (on && !offEl) {
      offEl = h("div", { class: "wake glass show", role: "status" }, h("span", { class: "spinner" }), h("span", { text: T("offline_msg") }));
      document.querySelectorAll(".wake").forEach((el) => el.remove());
      document.body.append(offEl);
    } else if (!on && offEl) { offEl.remove(); offEl = null; }
  }
  async function reconnect(pending) {
    for (;;) {
      try { await (pending || authenticate()); break; }
      catch (e) {
        pending = null;
        if (!Api.isDown(e) && e.code !== "RATE_LIMITED") { Api.setOffline(false); offlineBanner(false); return authError(e); }
        await new Promise((r) => setTimeout(r, 10000));
      }
    }
    Api.setOffline(false); offlineBanner(false); toast(T("back_online"));
    try { await Store.load(state.user); } catch (_) {}
    UI.dropInfo();
    if (!/^#\/(read|create)/.test(location.hash)) navigate();   // on n'interrompt ni une lecture ni un formulaire
  }
  async function enterOffline(pending) {
    state.user = savedUser();
    Api.setOffline(true); offlineBanner(true);
    reconnect(pending);
    await afterAuth();
  }

  /* ------------------------------------------------------------------ router */
  let navToken = 0;
  function parseHash() {
    const raw = location.hash.replace(/^#/, "") || "/";
    const [path, qs] = raw.split("?");
    return { path, q: new URLSearchParams(qs || "") };
  }
  const ROOTS = new Set(["/", "/browse", "/library", "/library/favorites", "/library/history", "/settings"]);
  const routes = [
    [/^\/?$/, (c) => Nexa.views.home(c)], [/^\/browse$/, (c) => Nexa.views.browse(c)], [/^\/ranking$/, (c) => Nexa.views.ranking(c)], [/^\/sainte-culture$/, (c) => Nexa.views.sainteCulture(c)], [/^\/manga\/(\d+)$/, (c) => Nexa.views.mangaPage(c)],
    [/^\/read\/(\d+)$/, (c) => Nexa.reader(c)], [/^\/library(?:\/(favorites|history))?$/, (c) => Nexa.views.library(c)],
    [/^\/notifications$/, (c) => Nexa.views.notifications(c)], [/^\/settings$/, (c) => Nexa.views.settings(c)],
    [/^\/create$/, (c) => Nexa.creator.hub(c)], [/^\/create\/new$/, (c) => Nexa.creator.form(c)], [/^\/review$/, (c) => Nexa.creator.review(c)],
    [/^\/review\/(\d+)$/, (c) => Nexa.creator.reviewOne(c)], [/^\/admins$/, (c) => Nexa.creator.admins(c)],
  ];
  const AUTH_CODES = ["NOT_MEMBER", "MAINTENANCE", "ACCOUNT_DISABLED", "INVALID_INIT_DATA", "REGISTRATION_CLOSED"];

  async function navigate() {
    const my = ++navToken;
    cleanups.splice(0).forEach((f) => { try { f(); } catch (_) {} });
    document.body.style.overflow = "";
    const { path, q } = parseHash();
    if (tg && tg.BackButton) { if (ROOTS.has(path)) tg.BackButton.hide(); else tg.BackButton.show(); }
    window.scrollTo(0, 0);
    for (const [rx, view] of routes) {
      const m = path.match(rx);
      if (!m) continue;
      const ctx = { params: m.slice(1), q, path, ok: () => my === navToken };
      try { await view(ctx); }
      catch (e) {
        if (!ctx.ok()) return;
        if (AUTH_CODES.includes(e.code)) return authError(e);
        if (e.code === "ADULT_REQUIRED") return Nexa.views.adultGate();
        const notFound = e.status === 404;
        const off = e.code === "NETWORK" && Api.isOffline();
        render(page({ title: T("sorry"), back: !ROOTS.has(path), body: empty("info", notFound ? T("not_found") : off ? T("offline_title") : T("error_title"), notFound ? "" : off ? T("offline_body") : T("error_body"),
          h("div", null,
            h("button", { class: "btn btn-primary", type: "button", onclick: navigate }, icon("refresh"), T("retry")),
            notFound || off ? null : h("small", { class: "credit", style: "text-align:center;margin-top:14px", text: "Code " + (e.status || e.code || "?") + " · " + String(e.message || "").slice(0, 120) }))) }),
        { tab: ROOTS.has(path) ? (path.split("/")[1] || "home") : null });
      }
      return;
    }
    location.replace("#/");
  }
  function onBack() {
    const bg = document.querySelector(".sheet-bg.show");                       // a bottom sheet is open: the back button closes it first
    if (bg) return bg.click();
    const btn = document.querySelector(".reader-bar.top .icon-btn");
    if (btn) return btn.click();
    if (typeof Nexa.beforeBack === "function" && Nexa.beforeBack()) return;    // a screen with unsaved work may keep the user on the page
    goBack();
  }

  /* ------------------------------------------------------------------ splash + wake-up banner */
  const splash = document.getElementById("splash");
  const t0 = Date.now();
  function endSplash() {
    if (!splash || splash.classList.contains("out")) return;
    setTimeout(() => { splash.classList.add("out"); setTimeout(() => splash.remove(), 700); }, Math.max(0, 1700 - (Date.now() - t0)));
  }
  let wakeEl;
  document.addEventListener("nexa:wake", (e) => {
    const hint = document.getElementById("splash-hint");
    if (offEl) return;
    if (e.detail) {
      if (hint) hint.textContent = `${T("wake_msg")}\n${T("wake_slow")}`;
      if (!wakeEl) { wakeEl = h("div", { class: "wake glass", role: "status" }, h("span", { class: "spinner" }), h("span", { text: T("wake_msg") })); document.body.append(wakeEl); }
      requestAnimationFrame(() => wakeEl && wakeEl.classList.add("show"));
    } else {
      if (hint) hint.textContent = "";
      if (wakeEl) { wakeEl.classList.remove("show"); const el = wakeEl; wakeEl = null; setTimeout(() => el.remove(), 600); }
    }
  });

  /* ------------------------------------------------------------------ landing (opened outside Telegram) */
  async function landing() {
    Nav.hide(); FX.setRefresh(null);
    let bot = (cfg.botUsername || "").replace(/^@/, "");
    const box = h("div", { class: "btns" });
    const paint = () => {
      box.replaceChildren(...[   // filtre : replaceChildren(null) afficherait le mot « null »
        bot ? h("button", { class: "btn btn-primary", type: "button", onclick: () => openLink(`https://t.me/${bot}`) }, icon("send"), T("open_in_telegram")) : null,
        h("button", { class: "btn" + (bot ? "" : " btn-primary"), type: "button", onclick: () => openLink(cfg.channelUrl) }, icon("send"), T("join_channel", { channel: cfg.channel })),
      ].filter(Boolean));
    };
    $root.replaceChildren(h("div", { class: "screen" },
      h("img", { class: "logo", src: "assets/logo-v2.png", alt: "Manga Gallery" }),
      h("span", { class: "landing-tag", text: T("landing_tag") }),
      h("h1", { class: "grad", text: T("landing_title") }),
      h("p", { text: T("landing_body") }), box));
    paint();
    if (!bot) {   // the backend knows the bot username: fetch it (public endpoint, no login needed)
      try { const c = await Promise.race([Api.config(), new Promise((_, rej) => setTimeout(rej, 7000))]); bot = (c && c.bot_username) || ""; if (bot) paint(); } catch (_) { /* optional */ }
    }
  }

  /* ------------------------------------------------------------------ boot */
  async function afterAuth() {
    // Favoris, historique et préférences ne retiennent jamais le logo : 2,5 s au plus, la suite arrive en arrière-plan.
    const loading = Store.load(state.user).catch(() => { /* the app still works from the cache */ });
    let late = false;
    await Promise.race([loading, new Promise((r) => setTimeout(() => { late = true; r(); }, 2500))]);
    I18n.onChange = (p) => Store.savePrefs({ language: p });
    Theme.onChange = (p) => Store.savePrefs({ theme: p });
    const sp = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;           // deep link: ?startapp=m12
    const m = sp && /^m(\d{1,9})$/.exec(sp);
    if (m && !location.hash) location.hash = `#/manga/${m[1]}`;
    // deep link from the bot's "Lire maintenant" button: https://site/?m=<manga id>   (Telegram may put its own #tgWebApp… data in the hash)
    const qm = new URLSearchParams(location.search).get("m");
    if (qm && /^\d{1,9}$/.test(qm)) {
      const h0 = location.hash;
      if (!h0 || h0 === "#" || h0 === "#/" || h0.startsWith("#tgWebApp")) { history.replaceState(null, "", location.pathname); location.hash = `#/manga/${qm}`; }
    }
    const goParam = new URLSearchParams(location.search).get("go");               // bot button "Ouvrir" for administrators
    if (goParam === "review" && state.user && state.user.is_moderator && (!location.hash || location.hash === "#/" || location.hash.startsWith("#tgWebApp"))) {
      history.replaceState(null, "", location.pathname); location.hash = "#/review";
    }
    if (tg && tg.BackButton) { tg.BackButton.offClick && tg.BackButton.offClick(onBack); tg.BackButton.onClick(onBack); }
    stack.length = 0; track();
    window.removeEventListener("hashchange", Nexa.shell.onHash);
    window.addEventListener("hashchange", Nexa.shell.onHash);
    const first = navigate();   // la page affiche son squelette tout de suite
    endSplash();
    await first;
    if (late) loading.then(() => { if (!/^#\/(read|create|review|admins)/.test(location.hash)) navigate(); });
  }
  async function boot() {
    if (tg) { try { tg.ready(); tg.expand(); tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (_) {} }
    Theme.apply(); I18n.apply();
    if (!Api.initData()) { endSplash(); return landing(); }
    // nom et description choisis dans l'administration (sans jamais retarder l'ouverture)
    Api.config().then((c) => {
      if (!c) return;
      if (c.app_name) { state.brand = c.app_name; try { localStorage.setItem("nexa:brand", c.app_name); } catch (_) {} document.title = c.app_name; const b = document.querySelector(".brand b"); if (b) b.textContent = c.app_name; }
      try { localStorage.setItem("nexa:deflang", c.default_language || ""); } catch (_) {}
    }).catch(() => {});
    const attempt = authenticate();
    try {
      const slow = await Promise.race([attempt.then(() => false), new Promise((r) => setTimeout(() => r(true), 6000))]);
      if (slow) return enterOffline(attempt);
    } catch (e) { return Api.isDown(e) ? enterOffline(null) : authError(e); }
    await afterAuth();
  }
  if (tg && tg.onEvent) tg.onEvent("themeChanged", () => Theme.apply());
  boot();
})();
