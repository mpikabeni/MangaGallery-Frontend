/* Nexa Admin - utilisateurs et administrateurs. Démarré par page-boot.js après la vérification de la session. */
"use strict";
(function () {
  const $ = (id) => document.getElementById(id);
  const state = { page: 1, pages: 1, search: "", role: "", status: "", editing: null, request: 0 };
  const ROLES = { owner: "Propriétaire", admin: "Administrateur", moderator: "Modérateur", user: "Membre" };
  const STATUS = { active: "Actif", inactive: "Inactif", suspended: "Suspendu", banned: "Banni" };
  const isOwner = () => !!(window.NEXA_ME && window.NEXA_ME.is_owner);
  const fail = (e) => showError((e && e.message) || "Une erreur est survenue.");

  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => (k === "text" ? (n.textContent = v) : n.setAttribute(k, v)));
    n.append(...kids.filter(Boolean));
    return n;
  };
  const when = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "-");
  const handle = (u) => (u.username && !u.username.startsWith("tg_") ? "@" + u.username : u.telegram_id ? String(u.telegram_id) : "-");
  const photo = (u) => (/^https?:\/\//.test(u.photo_url || "") ? u.photo_url : "assets/default-avatar.png");
  const message = (text) => $("users-table-body").replaceChildren(el("tr", {}, el("td", { colspan: "8", class: "loading-row", text })));

  async function load(quiet) {
    const mine = ++state.request;
    if (!quiet) message("Chargement des utilisateurs...");
    try {
      const r = await api.get("/users", { page: state.page, per_page: 20, search: state.search, role: state.role, status: state.status });
      if (mine !== state.request) return;
      state.pages = r.total_pages || 1;
      $("user-count").textContent = `${r.total} utilisateur${r.total > 1 ? "s" : ""}`;
      if (!r.items.length) message("Aucun utilisateur trouvé.");
      else $("users-table-body").replaceChildren(...r.items.map(row));
      document.querySelector(".pagination").style.display = state.pages > 1 ? "flex" : "none";
      $("pagination-info").textContent = `Page ${state.page} sur ${state.pages}`;
      $("previous-page").disabled = state.page <= 1;
      $("next-page").disabled = state.page >= state.pages;
      if (window.lucide) window.lucide.createIcons();
    } catch (e) {
      if (mine !== state.request) return;
      message("Chargement impossible. Appuie sur Actualiser.");
      fail(e);
    }
  }

  function row(u) {
    const action = (cls, icon, title, fn) => {
      const b = el("button", { type: "button", class: "action-button " + cls, title, "aria-label": title }, el("i", { "data-lucide": icon }));
      b.addEventListener("click", fn);
      return b;
    };
    return el("tr", {},
      el("td", {}, el("div", { class: "user-avatar" }, el("img", { src: photo(u), alt: "" }))),
      el("td", { text: u.name }),
      el("td", { text: handle(u) }),
      el("td", {}, el("span", { class: "role " + (u.staff === "owner" ? "super_admin" : u.staff), text: ROLES[u.staff] })),
      el("td", {}, el("span", { class: "status " + u.status, text: STATUS[u.status] || u.status })),
      el("td", { text: when(u.created_at) }),
      el("td", { text: when(u.last_login) }),
      el("td", {}, el("div", { class: "actions" },
        u.staff === "owner" ? null : action("edit", "pencil", "Modifier", () => edit(u)),
        u.staff === "user" || u.staff === "moderator" ? action("delete", "trash-2", "Supprimer", () => remove(u)) : null)));
  }

  function edit(u) {
    state.editing = u;
    $("user-name").value = u.name;
    $("user-telegram").value = handle(u);
    $("user-avatar").src = photo(u);
    $("user-role").value = u.staff;
    $("user-role").disabled = !isOwner();
    $("user-status").value = u.status;
    $("user-status").disabled = u.staff === "admin";
    $("user-modal").classList.remove("hidden");
  }
  const close = () => $("user-modal").classList.add("hidden");

  async function setRole(u, level) {
    if (level === "user") await api.delete(`/submissions/moderators/${u.id}`);
    else await api.post("/submissions/moderators", { user: String(u.telegram_id), level });
  }

  async function save(event) {
    event.preventDefault();
    const u = state.editing, level = $("user-role").value, status = $("user-status").value;
    const button = $("save-user-button");
    button.disabled = true;
    try {
      /* Statut d'abord : un compte réactivé peut ensuite recevoir un rôle. Un administrateur retiré peut ensuite être suspendu. */
      const roleChanged = isOwner() && level !== u.staff;
      if (roleChanged && u.staff === "admin") await setRole(u, level);
      if (!$("user-status").disabled || (roleChanged && u.staff === "admin")) {
        if (status !== u.status) await api.patch(`/users/${u.id}/status`, { status });
      }
      if (roleChanged && u.staff !== "admin") await setRole(u, level);
      close();
      showSuccess("Utilisateur mis à jour.");
    } catch (e) { fail(e); }
    button.disabled = false;
    await Promise.all([load(true), loadStaff()]);
  }

  async function remove(u) {
    if (!confirm(`Supprimer définitivement ${u.name} (favoris et historique compris) ?`)) return;
    try {
      await api.delete(`/users/${u.id}`);
      showSuccess("Utilisateur supprimé.");
      await Promise.all([load(true), loadStaff()]);
    } catch (e) { fail(e); }
  }

  /* ---- administrateurs et modérateurs (le propriétaire seul peut les gérer) ---- */
  async function loadStaff() {
    if (!isOwner()) return;
    $("staff-card").hidden = false;
    try {
      const { items } = await api.get("/submissions/moderators");
      $("staff-list").replaceChildren(...(items.length ? items.map((s) => {
        const del = el("button", { type: "button", class: "secondary-button", text: "Retirer" });
        del.addEventListener("click", async () => {
          if (!confirm(`Retirer les droits de ${s.name} ?`)) return;
          try { await api.delete(`/submissions/moderators/${s.id}`); showSuccess("Droits retirés."); await Promise.all([load(true), loadStaff()]); }
          catch (e) { fail(e); }
        });
        return el("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:10px" },
          el("span", { text: `${s.name}${s.username ? " (@" + s.username + ")" : ""} · ${ROLES[s.level]}` }), del);
      }) : [el("small", { text: "Aucun administrateur ajouté pour le moment." })]));
    } catch (e) { $("staff-list").replaceChildren(el("small", { text: e.message })); }
  }

  async function addStaff(event) {
    event.preventDefault();
    try {
      await api.post("/submissions/moderators", { user: $("staff-user").value.trim(), level: $("staff-level").value });
      $("staff-user").value = "";
      showSuccess("Ajouté.");
      await Promise.all([load(true), loadStaff()]);
    } catch (e) { fail(e); }
  }

  window.initializeUsersPage = async function () {
    let timer;
    $("search-user").addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.search = e.target.value.trim(); state.page = 1; load(); }, 300);
    });
    ["role", "status"].forEach((k) => $(k + "-filter").addEventListener("change", (e) => { state[k] = e.target.value; state.page = 1; load(); }));
    $("refresh-users").addEventListener("click", () => { load(); loadStaff(); });
    $("previous-page").addEventListener("click", () => { state.page--; load(); });
    $("next-page").addEventListener("click", () => { state.page++; load(); });
    $("user-form").addEventListener("submit", save);
    $("staff-form").addEventListener("submit", addStaff);
    $("close-user-button").addEventListener("click", close);
    $("close-user-modal").addEventListener("click", close);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    await Promise.all([load(), loadStaff()]);
  };
})();
