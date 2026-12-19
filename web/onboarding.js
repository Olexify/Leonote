// The welcome on a first start: five small steps on one card - the language, the look, what it is for (the side buttons
// shown), where the notes live, three keys - each one skippable,
// all of it skippable (Skip, Esc, a click beside the card). Shown once; Settings › App can show it again.

import { h } from "./util.js";
import { icon } from "./icons.js";
import { LANGS, currentLang, setLang, rememberLang } from "./i18n.js";
import { ACCENTS, ACCENT_NAMES } from "./settingsdata.js";
import { addVaultFolder, openVault } from "./vaults.js";

const STEP_KEY = "leonote.onboarding-step"; // the step to go on at, across the reload a language change makes
const LAST = 4;
// what Leonote is for, as groups of the side buttons; notes, search and Today stay whatever is picked
export const USES = [
  ["tasks", "Tasks and plans", "checkSquare", ["tasks", "calendar", "habits"]],
  ["focus", "Focus and breaks", "focus", ["focus", "timer", "fit"]],
  ["music", "Music and videos to watch", "music", ["music"]],
  ["draw", "Drawing", "palette", ["sketch"]],
  ["ai", "AI assistant", "sparkles", ["assistant"]],
];
/** The hidden side buttons for these picked uses, the rest of what was hidden before kept as it was. */
export function hiddenFor(picked, before = []) {
  const all = new Set(USES.flatMap((u) => u[3]));
  const keep = before.filter((id) => !all.has(id));
  return [...keep, ...USES.filter((u) => !picked.has(u[0])).flatMap((u) => u[3])];
}

/** Whether to show it at this start: never seen, and not someone who has used Leonote for a while already. */
export function wantsOnboarding(app) {
  if (app.settings.onboarded) return false;
  try { if (localStorage.getItem(STEP_KEY)) return true; } catch {}
  // an install from before the welcome existed: its notes or its levels say it is in use - marked seen, never shown
  const used = app.vault.notes.size > 12 || Number((app.stats && app.stats.data && app.stats.data.xp) || 0) > 50;
  if (used) { app.setSetting("onboarded", true); return false; }
  return true;
}

export function openOnboarding(app, { again = false } = {}) {
  let step = 0;
  try { step = Math.max(0, Math.min(LAST, Number(localStorage.getItem(STEP_KEY)) || 0)); } catch {}
  if (again) step = 0;
  const back = h("div", { class: "ob-back" });
  const card = h("div", { class: "ob-card", role: "dialog", "aria-modal": "true", "aria-label": "Welcome to Leonote" });
  back.append(card);

  const finish = () => {
    try { localStorage.removeItem(STEP_KEY); } catch {}
    app.setSetting("onboarded", true);
    back.classList.add("is-out");
    setTimeout(() => back.remove(), 180);
    document.removeEventListener("keydown", onKey, true);
    app.noteIds.ask(); // a vault that already has linked notes: asked here, as nothing is written into them before
  };
  const go = (n) => { step = n; try { localStorage.setItem(STEP_KEY, String(n)); } catch {} paint(); };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(); }
    else if (e.key === "Enter" && !e.target.closest("button")) { e.preventDefault(); step < LAST ? go(step + 1) : finish(); }
  };
  document.addEventListener("keydown", onKey, true);
  back.addEventListener("mousedown", (e) => { if (e.target === back) finish(); });

  const dots = () => h("div", { class: "ob-dots" }, Array.from({ length: LAST + 1 }, (_, i) => i).map((i) => h("span", { class: "ob-dot" + (i === step ? " is-on" : "") })));
  const head = (title, sub) => h("div", { class: "ob-head" }, h("h2", { text: title }), sub ? h("p", { text: sub }) : null);
  const foot = (next, nextLabel = "Continue") => h("div", { class: "ob-foot" }, dots(), h("span", { class: "ob-gap" }),
    h("button", { class: "btn btn-primary ob-next", onclick: next, autofocus: true }, nextLabel, icon("forward")));

  const phone = () => document.documentElement.classList.contains("is-phone");
  function paint() {
    const S = app.settings;
    let body;
    if (step === 0) {
      // the language: each in its own words, the one in use already picked; another one redraws the window in it
      const now = currentLang();
      body = [
        head("Welcome to Leonote", phone() ? "Your notes, tasks and the rest of your day - in plain files on this phone. First, your language:" : "Your notes, tasks and the rest of your day - in plain files on this computer. First, your language:"),
        h("div", { class: "ob-langs" }, LANGS.map(([code, name]) => h("button", { class: "ob-lang" + (code === now ? " is-on" : ""), lang: code,
          onclick: () => { if (code === now) { rememberLang(code); return go(1); } try { localStorage.setItem(STEP_KEY, "1"); } catch {} setLang(code, app); } },
          h("span", { class: "ob-lang-name", text: name }), code === now ? icon("check") : null))),
        foot(() => { rememberLang(now); go(1); }),
      ];
    } else if (step === 1) {
      const theme = (v, label, ic) => h("button", { class: "ob-choice" + (S.theme === v ? " is-on" : ""), onclick: () => { app.setSetting("theme", v); paint(); } }, icon(ic), h("span", { text: label }));
      body = [
        head("How it looks", "Light or dark, and a colour of your own. Both change any time in Settings."),
        h("div", { class: "ob-row" }, theme("dark", "Dark", "moon"), theme("light", "Light", "sun"), theme("system", "System", "monitor")),
        h("div", { class: "ob-accents" }, ["amber", "violet", "blue", "teal", "rose", "graphite"].map((k) =>
          h("button", { class: "ob-accent" + (S.accent === k || (!S.accent && k === "amber") ? " is-on" : ""), style: { "--c": ACCENTS[k] }, "aria-label": ACCENT_NAMES[k], title: ACCENT_NAMES[k], onclick: () => { app.setSetting("accent", k); paint(); } }))),
        foot(() => go(2)),
      ];
    } else if (step === 2) {
      const hidden = new Set(S.navHidden || []);
      const picked = new Set(USES.filter((u) => u[3].some((id) => !hidden.has(id))).map((u) => u[0]));
      const flip = (k) => { picked.has(k) ? picked.delete(k) : picked.add(k); app.setSetting("navHidden", hiddenFor(picked, S.navHidden || [])); paint(); };
      body = [
        head("What will you use it for?", phone() ? "Notes are always there. Pick the rest; the others hide from the side menu, and More at the bottom still has every one." : "Notes are always there. Pick the rest; the others hide from the sidebar and come back with a right-click on it."),
        h("div", { class: "ob-uses" }, USES.map(([k, label, ic]) => h("button", { class: "ob-choice ob-use" + (picked.has(k) ? " is-on" : ""), "aria-pressed": String(picked.has(k)), onclick: () => flip(k) },
          icon(ic), h("span", { text: label })))),
        foot(() => go(3)),
      ];
    } else if (step === 3) {
      const root = String(app.vault.root || "");
      const vaults = h("div", { class: "ob-vaults" });
      // a phone keeps the notes in Leonote's own storage: no folder to show, no Obsidian to switch to
      body = phone() ? [
        head("Where your notes live", "On this phone, as plain Markdown files. Settings › Backup carries every note to a computer and back - they stay yours."),
        foot(() => go(4)),
      ] : [
        head("Where your notes live", "Plain Markdown files in this folder. Back it up, sync it, or open it in another app - they stay yours. Leonote asks before it adds anything to notes you already have."),
        h("div", { class: "ob-path", title: root }, icon("folder"), h("span", { text: root || "LeoNote" })),
        h("div", { class: "ob-vaults" }, h("button", { class: "btn ob-vault", onclick: async () => { const v = await addVaultFolder(app); if (v) useVault(v.path, v.name); } }, icon("folderPlus"), h("span", { text: "Use another folder…" }))),
        vaults,
        foot(() => go(4)),
      ];
      // an Obsidian vault already on this computer can be used as it is
      if (!phone()) Promise.resolve(app.host.vaultCandidates ? app.host.vaultCandidates() : []).catch(() => []).then((list) => {
        const norm = (p) => String(p).replace(/[\\/]+$/, "").toLowerCase();
        const other = (list || []).filter((v) => v.exists && norm(v.path) !== norm(root));
        if (!other.length || step !== 3) return;
        vaults.replaceChildren(h("p", { class: "ob-note", text: "Already keep notes in Obsidian? Leonote can open that vault instead (it restarts):" }),
          ...other.slice(0, 4).map((v) => h("button", { class: "btn ob-vault", onclick: () => useVault(v.path, v.name) }, icon("folder"), h("span", { text: v.name }))));
      });
    } else {
      const tip = (keys, what) => h("div", { class: "ob-tip" }, h("kbd", { text: keys }), h("span", { text: what }));
      const tap = (ic, what) => h("div", { class: "ob-tip" }, h("kbd", {}, icon(ic)), h("span", { text: what }));
      body = [
        ...(phone() ? [
          head("Three taps are enough to start", "Everything else is under More, at the bottom right."),
          h("div", { class: "ob-tips" },
            tap("search", "Jump to any note, or make a new one by typing its name"),
            tap("calendar", "Today: today's note"),
            tap("folder", "Notes: every note and folder"))]
        : [
          head("Three keys are enough to start", "Everything else is found from these - this tour too, under Ctrl P."),
          h("div", { class: "ob-tips" },
            tip("Ctrl O", "Jump to any note, or make a new one by typing its name"),
            tip("Ctrl P", "Every command, by its name"),
            tip("Ctrl F", "Find, wherever you are"))]),
        // an empty vault: straight into a first note; otherwise back to where things were
        app.vault.notes.size ? foot(finish, "Done") : foot(() => { finish(); app.newNote({}); }, "Start writing"),
      ];
    }
    card.replaceChildren(h("button", { class: "ob-skip", onclick: finish }, "Skip"), ...body);
    requestAnimationFrame(() => { const b = card.querySelector(".ob-next"); if (b) b.focus(); });
  }
  async function useVault(path, name) {
    try { localStorage.setItem(STEP_KEY, "4"); } catch {}
    return openVault(app, path, name);
  }
  paint();
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add("is-in"));
}
