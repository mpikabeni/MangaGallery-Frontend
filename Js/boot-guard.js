/* Filet de sécurité : si l'écran de démarrage reste affiché trop longtemps, un toucher relance l'application (aucun message).
 * Chargé en premier, dans un fichier à part (la CSP interdit les scripts en ligne), en JavaScript ancien pour les vieux téléphones. */
(function () {
  "use strict";
  setTimeout(function () {
    var splash = document.getElementById("splash"), app = document.getElementById("app");
    if (!splash || splash.classList.contains("out")) return;
    if (app && app.firstChild) { splash.parentNode.removeChild(splash); return; }   // un écran est prêt derrière le logo
    splash.addEventListener("click", function () { location.reload(); });
  }, 12000);
})();
