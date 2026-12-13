/* Manga Gallery FR - creators: referral progress, publishing form, moderation (administrators) and co-administrators (owner). */
(function () {
  "use strict";
  const { h, icon, T, safeImg, haptic, toast, askConfirm, timeAgo, empty, skel, segmented, cover, avatar, sheet } = UI;
  const sh = () => Nexa.shell;
  const TYPES = ["manga", "webtoon", "comic"];

  const errMsg = (e, fallback) => (e && e.message && e.code !== "NETWORK" ? e.message : fallback || T("error_body"));
  const statusLabel = (s) => T({ pending: "status_pending", approved: "status_approved", rejected: "status_rejected" }[s] || "status_pending");
  const statusPill = (s) => h("span", { class: "st-pill " + s, text: statusLabel(s) });

  /* ================================================================== progress card (home + profile) */
  function card(opts = {}) {
    const box = h("div", { class: "creator-card" + (opts.compact ? " compact" : "") });
    const hole = h("div", { class: "skel" }); hole.style.height = "104px"; box.append(hole);
    const paint = (info) => {
      const need = info.required || 0, done = info.referrals || 0, open = !!info.eligible;
      const left = open ? h("span", { class: "cc-ico" }, icon("plus")) : UI.ring(done, need, 68);
      const title = open ? T("creator_unlocked") : T("creator_title");
      const body = open ? T("creator_unlocked_body") : T("creator_locked_body", { n: need });
      const main = h("a", { class: "cc-main", href: "#/create" }, left,
        h("div", { class: "cc-txt" }, h("b", { text: title }), h("span", { text: body }),
          open ? null : h("em", { text: T("creator_progress", { a: Math.min(done, need), b: need }) })), icon("chevron"));
      const acts = h("div", { class: "cc-acts" },
        open ? h("a", { class: "btn btn-primary btn-sm", href: "#/create/new" }, icon("plus"), T("creator_open")) : null,
        h("button", { class: "btn btn-sm" + (open ? "" : " btn-primary"), type: "button", onclick: UI.invite }, icon("share"), T("creator_share")),
        h("button", { class: "btn btn-sm icon-only", type: "button", "aria-label": T("creator_copy"), onclick: UI.copyLink }, icon("copy")));
      box.replaceChildren(main, acts);
    };
    UI.creatorInfo().then(paint).catch(() => {
      box.replaceChildren(h("div", { class: "cc-main" }, h("span", { class: "cc-ico" }, icon("users")),
        h("div", { class: "cc-txt" }, h("b", { text: T("invite_title") }), h("span", { text: T("invite_body") }))),
        h("div", { class: "cc-acts" }, h("button", { class: "btn btn-primary btn-sm", type: "button", onclick: UI.invite }, icon("send"), T("invite_btn"))));
    });
    return h("section", { class: "section reveal" }, box);
  }

  /* ================================================================== hub */
  async function hub(ctx) {
    const S = sh();
    S.render(S.page({ title: T("create_hub_title"), back: true, body: skel(3, 120) }), { tab: null });
    let info, mine;
    try { [info, mine] = await Promise.all([UI.creatorInfo(true), Api.get("/submissions/mine")]); }
    catch (e) { if (!ctx.ok()) return; throw e; }
    if (!ctx.ok()) return;
    const need = info.required || 0, done = info.referrals || 0;
    const steps = [[T("how_1"), done > 0 || info.eligible], [T("how_2", { n: need }), info.eligible], [T("how_3"), (mine.items || []).some((w) => w.status !== "rejected")]];
    const how = h("div", { class: "how card" }, h("h3", { text: T("how_title") }),
      steps.map(([txt, ok], i) => h("div", { class: "how-row" + (ok ? " ok" : "") }, h("span", { class: "how-n" }, ok ? icon("check") : String(i + 1)), h("span", { text: txt }))));
    const invited = (info.recent || []).length ? h("div", { class: "group" }, h("h3", { text: T("recent_invited") }),
      h("div", { class: "card invited" }, info.recent.map((u) => h("div", { class: "inv-row" }, avatar(u), h("span", { text: u.name }))))) : null;

    const list = h("div", { class: "list" });
    const paintWorks = () => {
      const items = mine.items || [];
      list.replaceChildren(...(items.length ? items.map((w) => {
        const row = h("div", { class: "work-row" },
          h("div", { class: "thumb" }, cover({ id: w.id, title: w.title, cover_url: w.cover_url })),
          h("div", { class: "body" }, h("b", { text: w.title }), statusPill(w.status),
            w.status === "rejected" && w.reject_reason ? h("small", { text: T("reject_reason_is", { r: w.reject_reason }) }) : h("small", { text: timeAgo(w.created_at) })),
          h("div", { class: "acts" },
            w.status === "approved" && w.manga_id ? h("a", { class: "icon-btn", href: `#/manga/${w.manga_id}`, "aria-label": T("open_work") }, icon("chevron")) : null,
            w.status !== "approved" ? h("button", { class: "icon-btn", type: "button", "aria-label": T("delete"), onclick: async () => {
              if (!(await askConfirm(T("work_delete_confirm")))) return;
              try { await Api.del(`/submissions/${w.id}`); mine.items = mine.items.filter((x) => x.id !== w.id); haptic("success"); paintWorks(); }
              catch (e) { haptic("error"); toast(errMsg(e)); }
            } }, icon("trash")) : null));
        return row;
      }) : [empty("book", T("no_works"))]));
    };
    paintWorks();
    const newBtn = info.eligible ? h("a", { class: "btn btn-primary btn-block", href: "#/create/new" }, icon("plus"), T("new_work")) : null;
    S.render(S.page({ title: T("create_hub_title"), back: true, body: [card(), how, newBtn ? h("div", { style: "margin-top:16px" }, newBtn) : null, invited,
      h("div", { class: "group" }, h("h3", { text: T("my_works") }), list)] }), { tab: null, refresh: () => hub(ctx) });
  }

  /* ================================================================== publishing form */
  async function form(ctx) {
    const S = sh();
    S.render(S.page({ title: T("new_work"), back: "#/create", body: skel(4, 90) }), { tab: null });
    let info, cats;
    try { [info, cats] = await Promise.all([UI.creatorInfo(true), Api.get("/categories")]); } catch (e) { if (!ctx.ok()) return; throw e; }
    if (!ctx.ok()) return;
    if (!info.eligible) { toast(T("creator_locked_body", { n: info.required })); return S.replaceRoute("#/create"); }

    const st = { title: "", desc: "", type: "manga", cat: "", chapterTitle: "", cover: null, pages: [], busy: 0, sent: false };
    const uploaded = new Set();
    const alive = () => ctx.ok();
    const dirty = () => !st.sent && (st.cover || st.pages.length || st.title || st.desc);
    const discard = () => { if (st.sent || !uploaded.size) return; Api.post("/submissions/discard", { urls: [...uploaded] }, { retries: 0 }).catch(() => {}); };
    Nexa.beforeBack = () => {
      if (!dirty()) return false;
      askConfirm(T("f_leave")).then((ok) => { if (ok) { Nexa.beforeBack = null; discard(); S.goBack("#/create"); } });
      return true;
    };
    S.onLeave(() => { Nexa.beforeBack = null; discard(); });

    const title = h("input", { type: "text", maxlength: "120", placeholder: T("f_title_ph"), "aria-label": T("f_title"), oninput: (e) => { st.title = e.target.value; } });
    const desc = h("textarea", { maxlength: "3000", rows: "4", placeholder: T("f_desc_ph"), "aria-label": T("f_desc"), oninput: (e) => { st.desc = e.target.value; } });
    const chapTitle = h("input", { type: "text", maxlength: "120", placeholder: "Ch. 1", "aria-label": T("f_chapter_title"), oninput: (e) => { st.chapterTitle = e.target.value; } });
    const typeSeg = segmented(TYPES.map((t) => [t, T("type_" + t)]), st.type, (id) => { st.type = id; });
    const chips = h("div", { class: "chips" });
    const paintChips = () => chips.replaceChildren(...[{ id: "", name: T("all"), color: null }, ...(Array.isArray(cats) ? cats : [])].map((c) => {
      const b = h("button", { class: "chip" + (String(c.id) === String(st.cat) ? " on" : ""), type: "button", onclick: () => { st.cat = String(c.id); haptic("select"); paintChips(); } }, c.id === "" ? null : h("i", { class: "dotc" }), c.id === "" ? T("all") : c.name);
      b.style.setProperty("--c", /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : "var(--accent)");
      return b;
    }));
    paintChips();

    /* cover */
    const coverFile = h("input", { type: "file", accept: "image/*", class: "hidden" });
    const coverBox = h("button", { class: "drop cover-drop", type: "button", onclick: () => coverFile.click() }, icon("image"), h("span", { text: T("f_pick_cover") }));
    const paintCover = (localUrl, progress) => {
      coverBox.classList.toggle("has", !!localUrl);
      coverBox.replaceChildren(...(localUrl ? [h("img", { src: localUrl, alt: "" }), progress != null ? h("span", { class: "drop-prog" }, h("i", { style: `width:${Math.round(progress * 100)}%` })) : h("span", { class: "drop-edit" }, icon("edit"), T("f_change"))]
        : [icon("image"), h("span", { text: T("f_pick_cover") })]));
    };
    coverFile.addEventListener("change", async () => {
      const f = coverFile.files && coverFile.files[0]; coverFile.value = "";
      if (!f) return;
      const local = URL.createObjectURL(f); paintCover(local, 0); st.busy++;
      try {
        const fd = new FormData(); fd.append("file", f);
        const r = await Api.upload("/submissions/cover", fd, { onProgress: (k) => paintCover(local, k) });
        if (st.cover) { uploaded.delete(st.cover); Api.post("/submissions/discard", { urls: [st.cover] }, { retries: 0 }).catch(() => {}); }
        st.cover = r.url; uploaded.add(r.url); paintCover(local); haptic("success");
      } catch (e) { st.cover = null; paintCover(null); haptic("error"); toast(errMsg(e, T("upload_error"))); }
      st.busy--;
    });

    /* pages */
    const pagesFile = h("input", { type: "file", multiple: true, accept: "image/*,.pdf,.cbz,.zip,.cbt", class: "hidden" });
    const pagesStatus = h("div", { class: "drop-status" });
    const thumbs = h("div", { class: "thumbs" });
    const pagesBox = h("button", { class: "drop pages-drop", type: "button", onclick: () => pagesFile.click() }, icon("upload"), h("span", { text: T("f_pick_pages") }));
    const clearPages = h("button", { class: "btn", type: "button", style: "display:none;margin-top:8px", onclick: () => {
      if (st.busy || !st.pages.length) return;
      const urls = st.pages; st.pages = []; urls.forEach((u) => uploaded.delete(u));
      Api.post("/submissions/discard", { urls }, { retries: 0 }).catch(() => {}); paintPages();
    } }, icon("trash"), T("f_clear_pages"));
    const paintPages = () => {
      clearPages.style.display = st.pages.length ? "" : "none";
      pagesBox.replaceChildren(icon("upload"), h("span", { text: st.pages.length ? T("f_add_more") : T("f_pick_pages") }));
      const tiles = st.pages.slice(0, 12).map((u) => h("span", { class: "tmb" }, h("img", { src: safeImg(u), alt: "", loading: "lazy", referrerpolicy: "no-referrer" })));
      if (st.pages.length > 12) tiles.push(h("span", { class: "tmb more", text: "+" + (st.pages.length - 12) }));
      thumbs.replaceChildren(...tiles);
      pagesStatus.textContent = st.pages.length ? T("f_pages_ready", { n: st.pages.length }) : "";
      pagesStatus.classList.toggle("ok", st.pages.length > 0);
    };
    pagesFile.addEventListener("change", async () => {
      const files = [...(pagesFile.files || [])]; pagesFile.value = "";
      if (!files.length) return;
      // Many photos easily weigh more than the server accepts in ONE request (60 MB): send them in several lots, in order.
      const isImg = (f) => /^image\//.test(f.type) || /\.(jpe?g|jfif|png|webp|gif|bmp)$/i.test(f.name);
      if (files.every(isImg)) files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const groups = []; let cur = [], size = 0;
      files.forEach((f) => {
        if (cur.length && (size + f.size > 40 * 1048576 || cur.length >= 60)) { groups.push(cur); cur = []; size = 0; }
        cur.push(f); size += f.size;
      });
      if (cur.length) groups.push(cur);
      st.busy++; pagesBox.setAttribute("disabled", "");
      try {
        for (let g = 0; g < groups.length; g++) {
          const tag = groups.length > 1 ? ` (${g + 1}/${groups.length})` : "";
          const fd = new FormData(); groups[g].forEach((f) => fd.append("files", f, f.name));
          pagesStatus.classList.remove("ok"); pagesStatus.textContent = T("f_sending") + tag;
          const r = await Api.upload("/submissions/pages", fd, { timeout: 600000, onProgress: (k) => { pagesStatus.textContent = T("f_sending") + tag + " " + Math.round(k * 100) + "%"; } });
          const t0 = Date.now(); let job;
          for (;;) {
            await new Promise((res) => setTimeout(res, 1400));
            if (!alive()) return;
            job = await Api.get(`/submissions/jobs/${r.job_id}`, null, { retries: 3 });
            if (job.status === "done") break;
            if (job.status === "error") throw new Api.ApiError(job.error || T("upload_error"), 400);
            pagesStatus.textContent = T("f_converting", { n: job.done || 0 }) + tag;
            if (Date.now() - t0 > 600000) throw new Api.ApiError(T("upload_error"), 504);
          }
          // new files are ADDED after the pages already sent (a second pick no longer throws the first one away)
          const added = job.pages || [], max = info.max_pages || 0;
          const room = max ? Math.max(0, max - st.pages.length) : added.length;
          if (added.length > room) {   // over the limit: keep what fits and release the rest
            const extra = added.slice(room);
            Api.post("/submissions/discard", { urls: extra }, { retries: 0 }).catch(() => {});
            toast(T("f_too_many", { n: max }));
          }
          st.pages = st.pages.concat(added.slice(0, room)); added.slice(0, room).forEach((u) => uploaded.add(u));
          if (alive()) paintPages();
          if (added.length > room) break;
        }
        haptic("success");
      } catch (e) { haptic("error"); toast(errMsg(e, T("upload_error"))); pagesStatus.textContent = ""; }
      st.busy--; pagesBox.removeAttribute("disabled"); if (alive()) paintPages();
    });

    /* submit */
    const send = h("button", { class: "btn btn-primary btn-block", type: "button", onclick: async () => {
      const fail = (k) => { haptic("error"); toast(T(k)); };
      if (st.busy) return toast(T("f_sending"));
      if (st.title.trim().length < 2) return fail("f_need_title");
      if (st.desc.trim().length < 10) return fail("f_need_desc");
      if (!st.cover) return fail("f_need_cover");
      if (!st.pages.length) return fail("f_need_pages");
      send.setAttribute("disabled", "");
      try {
        await Api.post("/submissions/", { title: st.title.trim(), description: st.desc.trim(), content_type: st.type, category_id: st.cat || null,
          cover_url: st.cover, pages: st.pages, chapter_title: st.chapterTitle.trim() }, { retries: 0 });
        st.sent = true; UI.dropInfo(); haptic("success"); FX.confetti(); toast(T("f_sent"));
        Nexa.beforeBack = null; S.replaceRoute("#/create");
      } catch (e) { send.removeAttribute("disabled"); haptic("error"); toast(errMsg(e)); }
    } }, icon("send"), T("f_submit"));

    const field = (label, ...kids) => h("div", { class: "field" }, h("label", { text: label }), ...kids);
    S.render(S.page({ title: T("new_work"), back: "#/create", body: h("div", { class: "form" },
      field(T("f_title"), title), field(T("f_desc"), desc), field(T("f_type"), typeSeg), field(T("f_category"), chips),
      field(T("f_cover"), coverBox, coverFile),
      field(T("f_pages"), pagesBox, pagesFile, pagesStatus, thumbs, clearPages, h("small", { class: "muted", text: T("f_hint_pages", { n: info.max_pages }) })),
      field(T("f_chapter_title"), chapTitle), h("div", { style: "margin-top:8px" }, send)) }), { tab: null });
  }

  /* ================================================================== moderation */
  const isMod = () => !!(sh().state.user && sh().state.user.is_moderator);

  async function review(ctx) {
    const S = sh();
    if (!isMod()) return S.replaceRoute("#/");
    let status = ["pending", "approved", "rejected"].includes(ctx.q.get("s")) ? ctx.q.get("s") : "pending", token = 0;
    const box = h("div", { class: "list" });
    const row = (w) => h("a", { class: "work-row press", href: `#/review/${w.id}` },
      h("div", { class: "thumb" }, cover({ id: w.id, title: w.title, cover_url: w.cover_url })),
      h("div", { class: "body" }, h("b", { text: w.title }), h("small", { text: `${T("by_author", { name: (w.author && w.author.name) || "—" })} · ${T("pages_n", { n: w.pages_count })}` }),
        h("small", { text: timeAgo(w.created_at) })), statusPill(w.status));
    const load = async () => {
      const my = ++token; box.replaceChildren(...skel(3, 88));
      try {
        const r = await Api.get("/submissions/review", { status, per_page: 40 });
        if (my !== token || !ctx.ok()) return;
        box.replaceChildren(...((r.items || []).length ? r.items.map(row) : [empty("inbox", T("review_empty_title"), T("review_empty_body"))]));
      } catch (_) { if (my === token) box.replaceChildren(empty("info", T("error_title"), T("error_body"))); }
    };
    const seg = segmented([["pending", T("tab_pending")], ["approved", T("tab_approved")], ["rejected", T("tab_rejected")]], status, (id) => { status = id; history.replaceState(null, "", "#/review?s=" + id); load(); });
    S.render(S.page({ title: T("review_title"), back: "#/settings", body: [seg, h("div", { style: "margin-top:16px" }, box)] }), { tab: null, refresh: load });
    load();
  }

  async function reviewOne(ctx) {
    const S = sh(), id = Number(ctx.params[0]);
    if (!isMod()) return S.replaceRoute("#/");
    S.render(S.page({ title: "", back: "#/review", body: skel(3, 120) }), { tab: null });
    const r = await Api.get(`/submissions/review/${id}`);
    if (!ctx.ok()) return;
    const w = r.submission, author = w.author || {};
    const viewer = (url) => {
      const ov = h("div", { class: "lightbox", onclick: () => ov.remove() }, h("img", { src: safeImg(url), alt: "", referrerpolicy: "no-referrer" }));
      document.body.append(ov);
    };
    const finish = (msg) => { haptic("success"); toast(msg); UI.dropInfo(); S.goBack("#/review"); };
    const act = async (path, body, okMsg) => {
      try { await Api.post(`/submissions/review/${id}/${path}`, body || {}, { retries: 0 }); finish(okMsg); }
      catch (e) { haptic("error"); toast(e && e.status === 409 ? T("already_done") : errMsg(e)); }
    };
    const rejectSheet = () => {
      const reason = h("textarea", { maxlength: "500", rows: "3", placeholder: T("reject_ask") });
      const go = h("button", { class: "btn btn-primary btn-block", type: "button", onclick: () => { go.setAttribute("disabled", ""); s.close(); act("reject", { reason: reason.value.trim() }, T("rejected_ok")); } }, T("reject_send"));
      const s = sheet(T("reject"), h("div", { style: "display:grid;gap:12px" }, reason, go));
    };
    const pending = w.status === "pending";
    const body = [
      h("div", { class: "m-head" }, h("div", { class: "tilt-wrap" }, cover({ id: w.id, title: w.title, cover_url: w.cover_url })),
        h("div", { style: "min-width:0;flex:1" }, h("h2", { text: w.title }),
          h("div", { class: "m-meta" }, statusPill(w.status), h("span", { class: "tag", text: T("type_" + w.content_type) }), w.category ? h("span", { class: "tag", text: w.category.name }) : null))),
      h("div", { class: "author-row card" }, avatar(author), h("div", {}, h("b", { text: author.name || "—" }), h("small", { class: "muted", text: (author.username ? "@" + author.username + " · " : "") + timeAgo(w.created_at) }))),
      h("section", { class: "section" }, h("p", { class: "desc", text: w.description || "" })),
      w.status === "rejected" && w.reject_reason ? h("div", { class: "soon-box" }, h("b", { text: T("status_rejected") }), h("p", { text: T("reject_reason_is", { r: w.reject_reason }) })) : null,
      (w.pages || []).length ? h("section", { class: "section" }, h("div", { class: "section-head" }, h("h2", { text: `${T("review_pages")} (${w.pages.length})` })),
        h("div", { class: "page-grid" }, w.pages.map((u, i) => h("button", { class: "pg-thumb", type: "button", onclick: () => viewer(u) }, h("img", { src: safeImg(u), alt: "", loading: "lazy", referrerpolicy: "no-referrer" }), h("span", { text: String(i + 1) }))))) : null,
      pending ? h("div", { class: "review-bar" },
        h("button", { class: "btn", type: "button", onclick: rejectSheet }, icon("xcircle"), T("reject")),
        h("button", { class: "btn btn-primary", type: "button", onclick: async (ev) => { ev.currentTarget.setAttribute("disabled", ""); await act("approve", {}, T("approved_ok")); } }, icon("check"), T("approve"))) : null,
      w.status === "approved" && w.manga_id ? h("a", { class: "btn btn-block", href: `#/manga/${w.manga_id}`, style: "margin-top:16px" }, T("open_work")) : null,
    ];
    S.render(S.page({ title: T("review_title"), back: "#/review", body }), { tab: null });
  }

  /* ================================================================== co-administrators (owner) */
  async function admins(ctx) {
    const S = sh();
    if (!(S.state.user && S.state.user.is_owner)) return S.replaceRoute("#/");
    const list = h("div", { class: "list" });
    const input = h("input", { type: "text", placeholder: T("admin_add_ph"), maxlength: "100", autocomplete: "off", autocapitalize: "off", "aria-label": T("admin_add") });
    let items = [], level = "admin";
    const levels = segmented([["admin", T("role_admin")], ["moderator", T("role_mod")]], level, (id) => { level = id; });
    const paint = () => list.replaceChildren(...(items.length ? items.map((u) => h("div", { class: "work-row" }, avatar(u),
      h("div", { class: "body" }, h("b", { text: u.name }), h("small", { text: [u.username ? "@" + u.username : "", T(u.level === "admin" ? "role_admin" : "role_mod")].filter(Boolean).join(" · ") })),
      h("button", { class: "icon-btn", type: "button", "aria-label": T("delete"), onclick: async () => {
        if (!(await askConfirm(T("admin_remove_confirm")))) return;
        try { await Api.del(`/submissions/moderators/${u.id}`); items = items.filter((x) => x.id !== u.id); haptic("success"); toast(T("admin_removed")); paint(); }
        catch (e) { haptic("error"); toast(errMsg(e)); }
      } }, icon("trash")))) : [empty("shield", T("admins_empty"))]));
    const add = h("button", { class: "btn btn-primary", type: "button", onclick: async () => {
      const v = input.value.trim(); if (!v) return;
      add.setAttribute("disabled", "");
      try { const r = await Api.post("/submissions/moderators", { user: v, level }, { retries: 0 }); items = items.filter((x) => x.id !== r.user.id).concat(r.user); input.value = ""; haptic("success"); toast(T("admin_added")); paint(); }
      catch (e) { haptic("error"); toast(errMsg(e)); }
      add.removeAttribute("disabled");
    } }, icon("plus"), T("admin_add"));
    S.render(S.page({ title: T("admins_title"), back: "#/settings", body: [h("p", { class: "muted", style: "font-size:13.5px;line-height:1.5", text: T("admins_hint") }),
      h("div", { style: "margin-top:14px" }, levels), h("div", { class: "add-row", style: "margin-top:10px" }, input, add), h("div", { style: "margin-top:18px" }, list)] }), { tab: null });
    try { items = (await Api.get("/submissions/moderators")).items || []; } catch (_) { items = []; }
    if (ctx.ok()) paint();
  }

  Nexa.creator = { card, hub, form, review, reviewOne, admins };
})();
