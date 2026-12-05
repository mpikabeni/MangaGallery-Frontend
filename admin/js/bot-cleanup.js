/* Admin / Utilisateurs - détecter puis supprimer les comptes qui ont bloqué le bot. */
"use strict";
(function () {
  const api = window.api || window.API;
  const notify = (m, t) => (typeof showToast === "function" ? showToast(m, t || "info") : alert(m));
  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : k === "style" ? (n.style.cssText = v) : n.setAttribute(k, v)));
    kids.forEach((c) => c && n.append(c));
    return n;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  document.addEventListener("DOMContentLoaded", () => {
    const anchor = document.querySelector("section.toolbar");
    if (!anchor || !api) return;

    const stat = (label) => { const b = el("b", { text: "–", style: "display:block;font-size:22px" }); return [el("div", { style: "text-align:center;min-width:92px" }, b, el("small", { text: label })), b]; };
    const [sBlocked, bBlocked] = stat("Ont bloqué le bot"), [sDead, bDead] = stat("Comptes supprimés Telegram");
    const [sUnreach, bUnreach] = stat("Jamais démarré (gardés)"), [sOk, bOk] = stat("Joignables"), [sNew, bNew] = stat("Pas encore analysés");
    const info = el("p", { style: "margin:0;font-size:13px;opacity:.8;line-height:1.5", text: "Telegram ne fournit pas la liste des personnes qui ont bloqué le bot. L'analyse teste chaque compte avec une action invisible (aucun message n'est envoyé), puis tu peux supprimer ceux qui ont bloqué le bot ou dont le compte Telegram n'existe plus. Les personnes qui n'ont jamais appuyé sur Démarrer utilisent peut-être la Mini App : elles sont toujours conservées." });
    const progress = el("div", { style: "height:8px;border-radius:99px;background:rgba(128,128,128,.25);overflow:hidden;display:none" }, el("i", { style: "display:block;height:100%;width:0;background:#7c5cff;transition:width .3s" }));
    const bar = progress.firstChild, status = el("small", { text: "", style: "min-height:18px" });
    const scanBtn = el("button", { type: "button", class: "primary-button", text: "Analyser les comptes" });
    const stopBtn = el("button", { type: "button", class: "secondary-button", text: "Arrêter", style: "display:none" });
    const purgeBtn = el("button", { type: "button", class: "secondary-button", text: "Supprimer les comptes bloqués", disabled: "" });
    const card = el("section", { style: "display:grid;gap:14px;padding:18px;margin:0 0 18px;border:1px solid rgba(128,128,128,.28);border-radius:16px" },
      el("h2", { text: "Comptes ayant bloqué le bot", style: "margin:0;font-size:17px" }), info,
      el("div", { style: "display:flex;flex-wrap:wrap;gap:14px" }, sBlocked, sDead, sUnreach, sOk, sNew),
      progress, status, el("div", { style: "display:flex;flex-wrap:wrap;gap:10px" }, scanBtn, stopBtn, purgeBtn));
    anchor.before(card);

    let counts = null, stop = false, running = false;
    async function refresh() {
      try {
        counts = await api.get("/api/users/bot-status");
        bBlocked.textContent = counts.blocked; bDead.textContent = counts.deactivated; bUnreach.textContent = counts.unreachable;
        bOk.textContent = counts.ok; bNew.textContent = counts.unchecked;
        const n = counts.blocked + counts.deactivated;
        purgeBtn.textContent = n ? `Supprimer ${n} compte${n > 1 ? "s" : ""}` : "Supprimer les comptes bloqués";
        if (n && !running) purgeBtn.removeAttribute("disabled"); else purgeBtn.setAttribute("disabled", "");
      } catch (e) { status.textContent = (e && e.message) || "Impossible de charger les statistiques."; }
    }

    scanBtn.addEventListener("click", async () => {
      if (running) return;
      running = true; stop = false;
      scanBtn.setAttribute("disabled", ""); purgeBtn.setAttribute("disabled", ""); stopBtn.style.display = ""; progress.style.display = "";
      let after = 0, done = 0;
      const total = (counts && counts.total) || 0;
      try {
        while (!stop) {
          const r = await api.post("/api/users/bot-scan", { after_id: after, limit: 100 });
          done += r.processed || 0;
          bar.style.width = total ? Math.min(100, Math.round((done / total) * 100)) + "%" : "50%";
          status.textContent = `Analyse en cours… ${done}${total ? " / " + total : ""}`;
          if (r.retry_after) { status.textContent = `Telegram demande de patienter ${r.retry_after} s…`; await wait((r.retry_after + 1) * 1000); continue; }
          if (r.next_after_id == null) break;
          after = r.next_after_id;
        }
        status.textContent = stop ? `Analyse arrêtée (${done} comptes testés).` : `Analyse terminée : ${done} comptes testés.`;
        notify(stop ? "Analyse arrêtée" : "Analyse terminée", "success");
      } catch (e) { status.textContent = (e && e.message) || "L'analyse a échoué."; notify(status.textContent, "error"); }
      running = false; scanBtn.removeAttribute("disabled"); stopBtn.style.display = "none"; progress.style.display = "none";
      await refresh();
    });
    stopBtn.addEventListener("click", () => { stop = true; });

    purgeBtn.addEventListener("click", async () => {
      const n = (counts ? counts.blocked + counts.deactivated : 0);
      if (!n || !confirm(`Supprimer définitivement ${n} compte(s) (favoris, historique et progression compris) ?\n\nCette action est irréversible. L'administrateur, les co-administrateurs et les comptes connectés depuis l'analyse sont épargnés.`)) return;
      purgeBtn.setAttribute("disabled", "");
      try {
        const r = await api.post("/api/users/bot-purge", {});
        notify(r.message || "Comptes supprimés", "success"); status.textContent = r.message || "";
        const reload = document.getElementById("refresh-users"); if (reload) reload.click();
      } catch (e) { notify((e && e.message) || "Suppression impossible", "error"); }
      await refresh();
    });
    refresh();
  });
})();
