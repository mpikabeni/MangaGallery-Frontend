/* Réglages de la page Paramètres appliqués à toute l'administration. */
(function () {
  "use strict";
  const COLORS = { red: "#e11d2e", purple: "#7c3aed", blue: "#2563eb", green: "#16a34a" };
  let idle = null, delay = 0;
  const arm = () => {
    clearTimeout(idle);
    if (delay) idle = setTimeout(() => window.secureLogout(), delay);
  };
  ["click", "keydown", "scroll", "touchstart"].forEach((ev) => addEventListener(ev, arm, { passive: true, capture: true }));
  window.applyAdminPrefs = function (s) {
    if (!s) return;
    const root = document.documentElement.style;
    if (COLORS[s.accent_color]) root.setProperty("--accent", COLORS[s.accent_color]); else root.removeProperty("--accent");
    document.body.classList.toggle("sidebar-compact", s.sidebar_mode === "compact");
    delay = s.auto_logout ? Number(s.session_timeout || 60) * 60000 : 0;
    arm();
  };
})();

/* Nexa Admin - one boot script for every page (replaces 13 divergent inline scripts that double-initialised pages). */
"use strict";
(function () {
  // Pages whose own script already initialises itself on DOMContentLoaded are not initialised twice.
  const INIT = {
    notifications: "initializeNotificationsPage", reports: "initializeReportsPage", settings: "initializeSettingsPage",
    statistics: "initializeStatisticsPage", system: "initializeSystemPage", index: "initializeDashboardPage",
    mangas: "initializeMangasPage", users: "initializeUsersPage", chapters: "initializeChaptersPage", import: "initializeImportPage",
  };
  document.addEventListener("DOMContentLoaded", async () => {
    const page = (location.pathname.split("/").pop() || "index.html").replace(".html", "");
    const banner = (text, retry) => {
      let b = document.getElementById("boot-banner");
      if (!b) {
        b = document.createElement("div"); b.id = "boot-banner"; b.setAttribute("role", "alert");
        b.style.cssText = "margin:0 0 16px;padding:14px 16px;border-radius:12px;border:1px solid #f59e0b;display:flex;flex-wrap:wrap;gap:12px;align-items:center";
        (document.querySelector("main.main-content") || document.body).prepend(b);
      }
      b.textContent = text;
      if (retry) {
        const btn = document.createElement("button"); btn.type = "button"; btn.className = "primary-button"; btn.textContent = "Réessayer";
        btn.addEventListener("click", () => location.reload()); b.append(btn);
      }
    };
    const slow = setTimeout(() => banner("Le serveur se réveille, cela peut prendre une minute…"), 4000);
    try {
      const user = await protectPage();
      clearTimeout(slow); document.getElementById("boot-banner")?.remove();
      window.NEXA_ME = user;
      window.buildSidebar(user);
      if (window.syncThemeWithServer) window.syncThemeWithServer();   // not awaited: never delays the page
      if (page !== "settings") window.api.get("/api/settings").then((r) => window.applyAdminPrefs(r.settings)).catch(() => {});
      const d = document.getElementById("current-date");
      if (d) d.textContent = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const name = document.getElementById("admin-name"); if (name) name.textContent = user.name || user.username;
      const av = document.getElementById("admin-avatar"); if (av) av.src = (user.photo_url && /^https?:\/\//.test(user.photo_url)) ? user.photo_url : "assets/logo-v2.png";
      if (window.lucide) window.lucide.createIcons();
      const fn = INIT[page] && window[INIT[page]];
      if (typeof fn === "function") await fn();
    } catch (error) {
      console.error(error);
      clearTimeout(slow);
      banner("Impossible de charger la page : " + ((error && error.message) || "erreur inconnue"), true);
      document.querySelectorAll(".loading, .loading-row").forEach((n) => { n.textContent = "Non chargé"; });
      if (window.lucide) window.lucide.createIcons();
    }
  });
})();
