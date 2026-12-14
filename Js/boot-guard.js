/* Filet de sécurité : le logo ne doit jamais rester bloqué sans explication.
 * Chargé en premier, dans un fichier à part (la CSP interdit les scripts en ligne), en JavaScript ancien pour les vieux téléphones. */
(function () {
  "use strict";
  var error = "";
  window.addEventListener("error", function (e) {
    if (!error && e.message) error = e.message + " (" + String(e.filename || "").split("/").pop().split("?")[0] + ":" + e.lineno + ")";
  });
  window.addEventListener("unhandledrejection", function (e) {
    if (!error && e.reason) error = String(e.reason.message || e.reason);
  });
  setTimeout(function () {
    var splash = document.getElementById("splash"), app = document.getElementById("app");
    if (!splash || splash.classList.contains("out")) return;
    if (app && app.firstChild) { splash.parentNode.removeChild(splash); return; }   // un écran est prêt derrière le logo
    var fr = !/^en/i.test(navigator.language || "fr");
    document.getElementById("splash-hint").textContent =
      (fr ? "Le démarrage est bloqué.\nTouchez l’écran pour réessayer." : "Startup is stuck.\nTap the screen to retry.") +
      (error ? "\n" + error.slice(0, 120) : "");
    splash.addEventListener("click", function () { location.reload(); });
  }, 12000);
})();
