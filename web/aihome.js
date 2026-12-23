// The AI home (Alt+0); the box you open from anywhere (Ctrl+Shift+A) is aiquick.js.
// Its tabs: Home (a new request, and every chat there is: aichats.js), Chat (the Assistant), Activity (edits waiting, skills run,
// what Jev and agents did), Skills, Access (what agents may do with which
// folders) and Settings (the providers and the AI part of the app's settings).
// Around them, one of four layouts (aiLayout): "full" - the views as tabs and the projects along the top, the chats in a panel on the
// left; "projects" - the projects along the top, the chosen one's chats
// in a panel on the left; "folders" - both in the panel; "tabs" - the views and the chats as rows of tabs.

import { h } from "./util.js";
import { icon } from "./icons.js";
import { kbd, menu } from "./ui.js";
import { colorVar } from "./tabgroups.js";
import { mountChatTabs } from "./aitabs.js";
import { mountChats } from "./aichats.js";
import { openQuick } from "./aiquick.js";

const LAYOUTS = [["full", "Tabs and projects on top, chats on the left", "layoutFull"], ["projects", "Projects on top, chats on the left", "layoutBoth"], ["folders", "Projects and chats on the left", "layoutSide"], ["tabs", "Everything as tabs on top", "layoutTabs"]];
const NAV = { home: "home", activity: "bell", skills: "bolt", access: "lock", setup: "settings" };
const LOOKS = [["plain", "Plain"], ["islands", "Islands"], ["tinted", "In the project's colour"]];

/** Rows by when they were last said something in, newest first: [[heading, rows]]. */
export function byDay(rows, now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), DAY = 86400000;
  const out = [["Today", []], ["Yesterday", []], ["Last 7 days", []], ["Older", []]];
  for (const r of [...rows].sort((a, b) => (b.at || 0) - (a.at || 0))) out[r.at >= d0 ? 0 : r.at >= d0 - DAY ? 1 : r.at >= d0 - 7 * DAY ? 2 : 3][1].push(r);
  return out.filter(([, l]) => l.length);
}

/* ── the home ──────────────────────────────────────────────────────────── */

export function mountAiHome(app, el) {
  const S = app.settings;
  const TABS = [["home", "Home"], ["chat", "Chat"], ["activity", "Activity"], ["skills", "Skills"], ["access", "Access"], ["setup", "Settings"]];
  // opened on its Home, unless a tab was asked for (Home's "How to connect one") or you were in another of them
  if (S.aiHomeTab === "chat" || !TABS.some(([k]) => k === S.aiHomeTab)) app.setSetting("aiHomeTab", "home");
  let tab = S.aiHomeTab;
  const tabsEl = h("div", { class: "segmented aih-tabs" }); // the view's own tabs: the size of the other views' tabs (Workout, Player)
  const panes = Object.fromEntries(TABS.map(([k]) => [k, h("div", { class: "aih-pane aih-" + k, hidden: true })]));
  const projEl = h("div", { class: "aih-projects", role: "group", "aria-label": "Projects" });
  const side = h("nav", { class: "aih-side", "aria-label": "Chats" });
  const sideBtn = h("button", { class: "icon-btn aih-toggle", onclick: () => toggleSide() }, icon("sidebar"));
  const lookBtn = h("button", { class: "icon-btn", title: "Layout and look", "aria-label": "Layout and look", "aria-haspopup": "menu", onclick: () => { const b = lookBtn.getBoundingClientRect(); menu(b.right, b.bottom + 4, [
    { header: "Layout" }, ...LAYOUTS.map(([k, label]) => ({ label, checked: layout() === k, run: () => app.setSetting("aiLayout", k) })), "sep",
    { header: "Look" }, ...LOOKS.map(([k, label]) => ({ label, checked: look() === k, run: () => app.setSetting("aiLook", k) }))]); } }, icon("columns"));
  // the same, one click each; in a narrow pane only the menu has them
  const layoutEl = h("div", { class: "segmented is-small aih-layouts", role: "group", "aria-label": "Layout" },
    LAYOUTS.map(([k, label, ic]) => h("button", { class: "seg", dataset: { layout: k }, title: label, "aria-label": label, onclick: () => app.setSetting("aiLayout", k) }, icon(ic))));
  const root = h("div", { class: "aih" }, h("h1", { class: "sr-only", text: "Assistant" }),
    h("div", { class: "aih-top" }, sideBtn, tabsEl, projEl, h("span", { class: "fit-fill" }), layoutEl, lookBtn,
      h("button", { class: "btn aih-quick", title: "The chat, a skill, a task, a note, a search - Ctrl+Shift+A anywhere", "aria-label": "Ask, do, find…", onclick: () => openQuick(app) }, icon("bolt"), h("span", { text: "Ask, do, find…" }), kbd("Ctrl Shift A"))),
    h("div", { class: "aih-body" }, side, h("div", { class: "aih-veil", onclick: () => toggleSide(false) }), h("div", { class: "aih-main" }, ...Object.values(panes))));
  el.replaceChildren(root);
  const layout = () => (LAYOUTS.some(([k]) => k === S.aiLayout) ? S.aiLayout : "full");
  const bar = () => layout() === "full" || layout() === "projects"; // the projects are along the top
  const look = () => (LOOKS.some(([k]) => k === S.aiLook) ? S.aiLook : "plain");

  // the chat is the Assistant, mounted once, under its own browser-like tabs (aitabs.js)
  const chatTabs = mountChatTabs(app, panes.chat, { onSetup: () => setTab("setup") });
  const chatReady = chatTabs.ready;
  const chats = mountChats(app, panes.home, { project: () => project(), tabs: chatTabs, openSetup: () => setTab("setup"), toChat: () => { setTab("chat"); chatReady.then((c) => c.show()); } });

  let waiting = app.proposals ? app.proposals.count() : 0;

  /* ── the panel and the projects ── */
  const groups = () => S.aiThreadGroups || [];
  const project = () => (!bar() ? "*" : S.aiHomeProject === "" || groups().some((g) => g.id === S.aiHomeProject) ? S.aiHomeProject : "*");
  const groupOf = (r) => (groups().some((g) => g.id === r.t.group) ? r.t.group : "");
  const narrow = () => root.clientWidth <= 720;
  // beside the chat when there is room, over it when there is not
  function toggleSide(on) {
    if (narrow()) root.classList.toggle("is-drawer", on);
    else app.setSetting("aiPanel", on ?? S.aiPanel === false);
    paintFrame();
    if (root.classList.contains("is-drawer")) side.querySelector("button")?.focus();
  }
  const drawerDone = () => { if (root.classList.contains("is-drawer")) { root.classList.remove("is-drawer"); paintFrame(); } };
  side.addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("is-drawer")) { e.stopPropagation(); toggleSide(false); sideBtn.focus(); } });
  function paintFrame() {
    Object.assign(root.dataset, { layout: layout(), look: look() });
    for (const b of layoutEl.children) { const on = b.dataset.layout === layout(); b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", String(on)); }
    root.classList.toggle("is-side", S.aiPanel !== false);
    const open = narrow() ? root.classList.contains("is-drawer") : S.aiPanel !== false;
    root.classList.toggle("is-beside", open && !narrow() && layout() !== "tabs");
    sideBtn.title = open ? "Hide the panel" : "Show the panel";
    sideBtn.setAttribute("aria-label", sideBtn.title);
    sideBtn.setAttribute("aria-expanded", String(open));
    const t = chatTabs.current();
    const g = groups().find((x) => x.id === (project() !== "*" ? project() : tab === "chat" && t ? t.group : ""));
    root.style.setProperty("--pc", g ? colorVar(g.color) : "var(--accent)");
  }
  function newChat(g = project()) { drawerDone(); chatReady.then((c) => { chatTabs.blank(g === "*" ? null : g); setTab("chat"); c.show(); }); }
  function openChat(r) { drawerDone(); chats.open(r); }
  // in a chat, the project's newest one comes along; elsewhere only the lists change
  function pickProject(p) {
    app.setSetting("aiHomeProject", p);
    if (tab === "chat" && p !== "*") {
      const t = chatTabs.current();
      if (!t || ((groups().some((g) => g.id === t.group) && t.group) || "") !== p) {
        const r = chats.rows().filter((x) => groupOf(x) === p).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
        chatReady.then((c) => { if (r) chatTabs.openChat(r.id); else chatTabs.blank(p); c.show(); });
      }
    }
    paintSide();
    if (tab === "home") chats.repaint();
  }
  const newProject = () => { drawerDone(); setTab("chat"); chatReady.then(() => app.setSetting("aiHomeProject", chatTabs.newProject())); };
  const count = (rows, p) => rows.filter((r) => p === "*" || groupOf(r) === p).length;
  let drawn = "";
  const unfolded = new Set(); // lists shown whole
  function paintSide() {
    paintFrame();
    if (layout() === "tabs") return;
    const rows = chats.rows();
    const t = chatTabs.current();
    const here = tab === "chat" && t ? t.id : "";
    const p = layout() === "folders" ? "*" : project();
    const key = JSON.stringify([layout(), tab, p, here, waiting, new Date().toDateString(), [...unfolded], groups().map((g) => [g.id, g.name, g.color, g.collapsed]), rows.map((r) => [r.id, r.t.title, r.t.group, r.at])]);
    if (key === drawn) return;
    drawn = key;
    const had = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.k : "";
    const top = side.querySelector(".aih-side-list")?.scrollTop || 0;

    /* the projects along the top */
    const chip = (id, name, color, extra = {}) => h("button", { class: "aih-pchip" + (project() === id ? " is-on" : ""), dataset: { k: "p:" + id, project: id }, style: color ? `--gc:${color}` : null, "aria-pressed": String(project() === id), onclick: () => pickProject(id), ...extra },
      color ? h("i") : null, h("span", { text: name }), count(rows, id) ? h("small", { text: String(count(rows, id)) }) : null);
    projEl.replaceChildren(chip("*", "All chats"), ...groups().map((g) => chip(g.id, g.name || "Unnamed group", colorVar(g.color), { title: "Right-click for more", oncontextmenu: (e) => chatTabs.groupMenu(g, e) })),
      ...(groups().length ? [chip("", "No project")] : []),
      h("button", { class: "aih-pchip is-new", dataset: { k: "new" }, title: "New project", "aria-label": "New project", onclick: newProject }, icon("plus"), groups().length ? null : h("span", { text: "New project" })));
    projEl.querySelector(".is-on")?.scrollIntoView({ block: "nearest", inline: "nearest" });

    /* the panel */
    const row = (r) => {
      const g = groups().find((x) => x.id === r.t.group);
      const name = r.t.title || "New chat";
      return h("div", { class: "aih-item" + (r.id === here ? " is-on" : ""), draggable: "true", dataset: { id: r.id }, oncontextmenu: (e) => { e.preventDefault(); chats.menu(r, e.clientX, e.clientY); } },
        h("button", { class: "aih-item-open", dataset: { k: r.id }, title: name, "aria-current": r.id === here ? "true" : null, onclick: () => openChat(r) }, bar() && p === "*" && g ? h("i", { style: `--gc:${colorVar(g.color)}`, title: g.name || "Unnamed group" }) : null, h("span", { text: name })),
        h("button", { class: "aih-item-more", title: "More", "aria-label": `More for ${name}`, onclick: (e) => { const b = e.currentTarget.getBoundingClientRect(); chats.menu(r, b.right, b.bottom + 4); } }, icon("more")));
    };
    const some = (id, list, n) => [...list.slice(0, unfolded.has(id) ? 500 : n).map(row), list.length > n && !unfolded.has(id) ? h("button", { class: "aih-side-more", onclick: () => { unfolded.add(id); paintSide(); } }, `Show more (${list.length - n})`) : null];
    const newest = (id) => rows.filter((r) => groupOf(r) === id).sort((a, b) => (b.at || 0) - (a.at || 0));
    const folder = (id, name, color, g) => {
      const list = newest(id), shut = g ? !!g.collapsed : unfolded.has("shut");
      return h("section", { class: "aih-folder", dataset: { project: id }, style: color ? `--gc:${color}` : null },
        h("div", { class: "aih-folder-head" + (shut ? " is-shut" : ""), oncontextmenu: g ? (e) => chatTabs.groupMenu(g, e) : null },
          h("button", { class: "aih-folder-name", dataset: { k: "f:" + id }, "aria-expanded": String(!shut), onclick: () => { if (g) chatTabs.collapse(g.id); else { if (shut) unfolded.delete("shut"); else unfolded.add("shut"); } paintSide(); } }, icon("chevronDown"), color ? h("i") : null, h("span", { text: name }), list.length ? h("small", { text: String(list.length) }) : null),
          h("button", { class: "aih-item-more", title: "New chat here", "aria-label": `New chat in ${name}`, onclick: () => newChat(id) }, icon("plus"))),
        ...(shut ? [] : list.length ? some(id, list, 8) : [h("div", { class: "aih-side-empty", text: "No chats yet" })]));
    };
    const nav = ([k, label]) => h("button", { class: "aih-nav" + (k === tab ? " is-on" : ""), dataset: { k: "n:" + k }, "aria-current": k === tab ? "page" : null, onclick: () => { drawerDone(); setTab(k); } }, icon(NAV[k]), h("span", { text: label }), k === "activity" && waiting ? h("span", { class: "aih-dot", text: String(waiting) }) : null);
    const shown = rows.filter((r) => p === "*" || groupOf(r) === p);
    let left = unfolded.has(p) ? 500 : 40;
    side.replaceChildren(
      h("button", { class: "btn aih-newchat", dataset: { k: "chat" }, onclick: () => newChat() }, icon("plus"), h("span", { text: "New chat" })),
      ...(layout() === "full" ? [] : TABS.filter(([k]) => k !== "chat").map(nav)), // in "full" they are the tabs above,
      h("div", { class: "aih-side-list" }, ...(layout() === "folders"
        ? [h("div", { class: "aih-side-h" }, h("span", { text: "Projects" }), h("button", { class: "aih-item-more", title: "New project", "aria-label": "New project", onclick: newProject }, icon("plus"))), ...groups().map((g) => folder(g.id, g.name || "Unnamed group", colorVar(g.color), g)), folder("", groups().length ? "No project" : "Chats", "", null)]
        : shown.length ? [...byDay(shown).flatMap(([name, list]) => { const now = list.slice(0, Math.max(0, left)); left -= now.length; return now.length ? [h("div", { class: "aih-side-h" }, h("span", { text: name })), ...now.map(row)] : []; }), shown.length > 40 && !unfolded.has(p) ? h("button", { class: "aih-side-more", onclick: () => { unfolded.add(p); paintSide(); } }, `Show more (${shown.length - 40})`) : null].filter(Boolean)
          : [h("div", { class: "aih-side-empty", text: p === "*" ? "Your chats will be here" : "No chats here yet" })])),
      h("button", { class: "aih-nav is-quiet", onclick: () => { drawerDone(); setTab("home"); chats.list("archived"); } }, icon("archive"), h("span", { text: "Archived and trash" })));
    side.querySelector(".aih-side-list").scrollTop = top;
    if (had) root.querySelector(`[data-k="${CSS.escape(had)}"]`)?.focus();
  }
  // a chat dropped on a project, in the bar or the panel, goes into it
  let dragged = "";
  const into = (e) => dragged && e.target.closest && e.target.closest("[data-project]");
  const unmark = () => root.querySelectorAll(".is-drop").forEach((x) => x.classList.remove("is-drop"));
  root.addEventListener("dragstart", (e) => { const r = e.target.closest && e.target.closest(".aih-item"); dragged = r ? r.dataset.id : ""; if (r) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); } });
  root.addEventListener("dragover", (e) => { const to = into(e); unmark(); if (to && to.dataset.project !== "*") { e.preventDefault(); to.classList.add("is-drop"); } });
  root.addEventListener("drop", (e) => { const to = into(e); unmark(); if (to && to.dataset.project !== "*") { e.preventDefault(); chatTabs.moveTo(dragged, to.dataset.project || null); } dragged = ""; });
  root.addEventListener("dragend", () => { dragged = ""; unmark(); });
  app.bus.on("settings", (k) => {
    if (k === "aiThread" && project() !== "*") {
      // a chat of another project opened (a search, a project's room): the bar follows
      const t = chatTabs.current(), g = t ? groupOf({ t }) : "";
      if (g !== project()) app.setSetting("aiHomeProject", g);
    }
    if (k === "aiLayout") { drawn = ""; root.classList.remove("is-drawer"); if (tab === "home") chats.repaint(); }
    if (["aiLayout", "aiLook", "aiPanel", "aiThread", "aiThreads", "aiThreadsClosed", "aiThreadGroups", "aiHomeProject"].includes(k)) paintSide();
  });
  new ResizeObserver(() => { if (!narrow()) root.classList.remove("is-drawer"); paintFrame(); }).observe(root);

  function paintTabs() {
    paintSide();
    // the one shown is said (not only coloured), and a tab pressed from the keyboard keeps the focus
    const had = [...tabsEl.children].indexOf(document.activeElement); // the tab the keyboard is on, by place
    tabsEl.replaceChildren(...TABS.map(([k, label]) => h("button", { class: "seg" + (k === tab ? " is-active" : ""), "aria-pressed": String(k === tab), onclick: () => setTab(k) }, label, k === "activity" && waiting ? h("span", { class: "aih-dot", text: String(waiting) }) : null)));
    for (const [k, p] of Object.entries(panes)) p.hidden = k !== tab;
    if (had >= 0 && tabsEl.children[had]) tabsEl.children[had].focus();
  }
  function setTab(k) { tab = k; app.setSetting("aiHomeTab", k); paintTabs(); paintPane(); }
  app.bus.on("proposals", (n) => { waiting = n; paintTabs(); if (tab === "activity") paintPane(); });

  const ago = (t) => { const s = (Date.now() - new Date(t)) / 1000; return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(t).toLocaleDateString(); };

  async function paintActivity() {
    const p = panes.activity;
    let props = [];
    try { props = await app.host.proposalsList(); } catch {}
    const rows = [
      ...(S.skillRuns || []).map((r) => ({ at: r.at, icon: "bolt", text: (r.ok ? `${r.name}: done${r.proposals ? ` · ${r.proposals} edit${r.proposals === 1 ? "" : "s"} proposed` : ""}` : `${r.name}: stopped${r.proposals ? ` · ${r.proposals} edit${r.proposals === 1 ? "" : "s"} proposed` : ""}`), sub: r.trigger, run: () => app.skills.panel(r.path) })),
      ...(S.jevLog || []).map((r) => ({ at: r.at, icon: "sparkles", text: "Jev " + r.text, sub: "Jev" })),
      ...(app.activity || []).map((r) => ({ at: r.at, icon: "brain", text: `${r.by}: ${r.text}`, sub: "agent", run: r.path ? () => app.openNote(r.path, { newTab: true }) : null })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 80);
    p.replaceChildren(
      h("div", { class: "aih-sec" },
        h("div", { class: "aih-sec-head" }, h("h2", { text: props.length ? `${props.length} edit${props.length === 1 ? "" : "s"} waiting for you` : "No edits waiting" }), h("span", { class: "fit-fill" }), props.length ? h("button", { class: "btn btn-primary", onclick: () => app.proposals.review() }, "Review") : null),
        ...props.slice(0, 8).map((x) => h("button", { class: "aih-row", onclick: () => app.proposals.review() }, icon("edit"), h("span", { class: "aih-row-text", text: x.path }), h("span", { class: "aih-row-sub", text: `${x.agent} · ${x.kind === "append" ? "adds" : x.now == null ? "new" : "rewrites"}` })))),
      h("div", { class: "aih-sec" },
        h("div", { class: "aih-sec-head" }, h("h2", { text: "What happened" })),
        ...(rows.length ? rows.map((r) => h(r.run ? "button" : "div", { class: "aih-row", onclick: r.run || null }, icon(r.icon), h("span", { class: "aih-row-text", text: r.text }), h("span", { class: "aih-row-sub", text: `${r.sub} · ${ago(r.at)}` })))
          : [h("div", { class: "aih-empty", text: "Nothing yet - skills run, Jev's decisions and agents' edits show here." })])));
  }

  function paintSkills() {
    const p = panes.skills;
    const body = h("div", { class: "sk-list" });
    p.replaceChildren(h("div", { class: "aih-sec-head" }, h("h2", { text: "Skills - notes that do things" }), h("span", { class: "fit-fill" }),
      h("button", { class: "btn", onclick: () => app.skills.ask() }, icon("sparkles"), "Ask…"),
      h("button", { class: "btn", onclick: () => app.skills.newSkill() }, icon("plus"), "New skill")), body);
    app.skills.listInto(body);
  }

  function paintAccess() {
    const p = panes.access;
    const rules = app.proposals ? app.proposals.rules() : { default: "review", folders: {} };
    const MODES = [["private", "Private", "not seen"], ["review", "Review", "changes wait for you"], ["open", "Open", "written at once"]];
    const seg = (now, pick) => h("div", { class: "segmented is-small" }, ...MODES.map(([v, label, hint]) => h("button", { class: "seg" + (now === v ? " is-active" : ""), title: hint, onclick: () => pick(v) }, label)));
    const set = async (f, m) => { await app.proposals.setAccess(f, m); paintAccess(); };
    p.replaceChildren(
      h("p", { class: "aih-note", text: "What AI agents and skills may do with your notes. A folder's setting covers what is in it; a note can say for itself with ai: private at its top. Private folders show a lock in the tree." }),
      h("div", { class: "aih-sec" }, h("div", { class: "aih-sec-head" }, h("h2", { text: "Every note, unless its folder says" }), h("span", { class: "fit-fill" }), seg(rules.default || "review", (m) => set("", m)))),
      h("div", { class: "aih-sec" },
        h("div", { class: "aih-sec-head" }, h("h2", { text: "Folders" }), h("span", { class: "fit-fill" }),
          h("button", { class: "btn", onclick: () => app.palette("move", { onPick: (f) => { if (f) set(f, "private"); } }) }, icon("folderPlus"), "Add a folder…")),
        ...Object.entries(rules.folders || {}).sort().map(([f, m]) => h("div", { class: "aih-row" }, icon(m === "private" ? "lock" : "folder"), h("span", { class: "aih-row-text", text: f }), seg(m, (v) => set(f, v)),
          h("button", { class: "icon-btn", title: "As its parent", onclick: () => set(f, null) }, icon("x")))),
        !Object.keys(rules.folders || {}).length ? h("div", { class: "aih-empty", text: "No folder has its own setting. Right-click one in the tree, or add it here." }) : null));
  }

  // the providers (the Assistant draws them) and the app's own AI settings: the same card Settings shows, moved here
  const aiSettings = h("div", { class: "aih-settings" });
  async function paintSetup() {
    if (!aiSettings.parentElement) panes.setup.append(h("div", { class: "aih-providers" }), aiSettings);
    app.settingsAi(aiSettings);
    (await chatReady).setup(panes.setup.firstElementChild);
  }

  function paintPane() {
    if (tab === "home") chats.show();
    else if (tab === "activity") paintActivity();
    else if (tab === "skills") paintSkills();
    else if (tab === "access") paintAccess();
    else if (tab === "setup") paintSetup();
  }
  app.bus.on("ai-activity", () => { if (tab === "activity") paintActivity(); });
  app.bus.on("aiaccess", () => { if (tab === "access") paintAccess(); });
  paintTabs();
  paintPane();

  return {
    tell(text) { setTab("home"); chats.tell(text); },
    // the tab asked for from elsewhere (Home's "How to connect one" opens Settings)
    show() { if (S.aiHomeTab !== tab && TABS.some(([k]) => k === S.aiHomeTab)) tab = S.aiHomeTab; paintTabs(); paintPane(); if (tab === "chat") chatReady.then((c) => c.show()); },
    ask(o) { setTab("chat"); chatReady.then((c) => c.ask(o)); },
    /** A project room's chat: its group, the chat asked for, and maybe a question. */
    // a thread carried over from elsewhere gets a chat of its own: the open one is kept as it is
    adopt(m) { setTab("chat"); chatReady.then((c) => { chatTabs.newThread(); c.adopt(m); c.show(); }); },
    project(o) { setTab("chat"); chatReady.then((c) => { chatTabs.forProject(o); c.show(); if (o.prompt) c.ask({ prompt: o.prompt }); }); },
    /** A chat by its id, open or closed. */
    open(id) { setTab("chat"); chatReady.then(() => chatTabs.openChat(id)); },
    tab: setTab,
  };
}
