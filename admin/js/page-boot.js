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
    mangas: "initializeMangasPage", chapters: "initializeChaptersPage", import: "initializeImportPage",
  };
  document.addEventListener("DOMContentLoaded", async () => {
    const page = (location.pathname.split("/").pop() || "index.html").replace(".html", "");
    try {
      const user = await protectPage();
      window.buildSidebar(user);
      if (window.syncThemeWithServer) window.syncThemeWithServer();   // not awaited: never delays the page
      if (page !== "settings") window.api.get("/api/settings").then((r) => window.applyAdminPrefs(r.settings)).catch(() => {});
      const d = document.getElementById("current-date");
      if (d) d.textContent = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const name = document.getElementById("admin-name"); if (name) name.textContent = user.name || user.username;
      const av = document.getElementById("admin-avatar"); if (av) av.src = (user.photo_url && /^https?:\/\//.test(user.photo_url)) ? user.photo_url : "assets/logo.png";
      if (window.lucide) window.lucide.createIcons();
      const fn = INIT[page] && window[INIT[page]];
      if (typeof fn === "function") await fn();
    } catch (error) {
      console.error(error);
      if (window.lucide) window.lucide.createIcons();
    }
  });
})();
