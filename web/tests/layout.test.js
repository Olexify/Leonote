import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("Focus keeps the shared page width, so switching from Tasks does not shift the page", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  for (const c of ["areas-view", "tasks-view"]) assert.doesNotMatch(css, new RegExp(`^\\.${c}\\s*\\{[^}]*max-width`, "m"), c);
});

test("a button in an empty state keeps a gap from the words above it", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.match(css, /\.empty-state p \+ \.btn \{ margin-top: \d+px; \}/);
});

test("the Assistant's empty state does not carry the page-sized padding (its button stays in a short window)", () => {
  const css = readFileSync(new URL("../styles/assistant.css", import.meta.url), "utf8");
  assert.match(css, /^\.empty-state\.ai-empty \{ padding-block: 16px; \}/m);
});

test("Search's scope row wraps instead of hiding scopes, and its sort button stays one line", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.match(css, /\.sv-bar > \.segmented \{ flex-wrap: wrap; \}/);
  assert.match(css, /\.sv-bar \.chip-btn \{ white-space: nowrap; \}/);
});

test("the Settings option count reads as a count in every language, not as 'options of N'", () => {
  for (const l of ["de", "es", "ja", "pl", "pt", "uk"]) {
    const v = JSON.parse(readFileSync(new URL(`../locales/${l}.json`, import.meta.url), "utf8"))["{0} options"];
    assert.doesNotMatch(v, /\{0\}-|de \{0\}|\{0\}の|Параметри \{0\}/, l + ": " + v);
  }
});

test("the Trash bar wraps and its buttons keep their words on one line", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.match(css, /^\.trash-bar \{[^}]*flex-wrap: wrap;/m);
  assert.match(css, /\.trash-bar \.btn, \.trash-keep \{ white-space: nowrap; \}/);
  assert.match(css, /\.trash-bar > \.btn-danger \{ margin-left: auto; \}/);
});

test("light theme: the faintest text (--text-4) is readable on white, 4.5:1 or more", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const block = css.slice(css.indexOf(':root[data-theme="light"] {'));
  const hex = block.match(/--text-4: #([0-9a-f]{6})/)[1];
  const L = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  assert.ok((1.05) / (L(hex) + 0.05) >= 4.5, hex);
});

test("dark theme: the faintest text (--text-4) is readable on the page background, 4.5:1 or more", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf(':root[data-theme="light"] {'));
  const L = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const fg = root.match(/--text-4: #([0-9a-f]{6})/)[1], bg = root.match(/--bg: #([0-9a-f]{6})/)[1];
  assert.ok((L(fg) + 0.05) / (L(bg) + 0.05) >= 4.5, fg + " on " + bg);
});

test("habits: a day cell names its day in words (it said 2026-12-12) and says whether it is ticked", () => {
  const src = readFileSync(new URL("../habits.js", import.meta.url), "utf8");
  assert.ok(/class: "hg-cell"[^\n]*title: fmtDay\(x\), "aria-pressed": String\(on\)/.test(src));
});

test("every switch tells a screen reader it is a switch and whether it is on", () => {
  for (const f of ["focus.js", "settings.js", "deskbreak.js"]) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    for (const m of src.matchAll(/h\("button", \{ class: "switch"(?:[^\n]*\n){1,4}/g)) assert.ok(/role: "switch"/.test(m[0]) && /aria-checked/.test(m[0]), f + ": " + m[0].slice(0, 80));
  }
});

test("segmented rows tell a screen reader which choice is picked: h() sets aria-pressed, main.js keeps it in step", () => {
  const util = readFileSync(new URL("../util.js", import.meta.url), "utf8"), main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.ok(/\(\^\| \)seg\( \|\$\)\/\.test\(v\)[^\n]*setAttribute\("aria-pressed"/.test(util));
  assert.ok(/new MutationObserver\([^\n]*classList\.contains\("seg"\)[^\n]*aria-pressed/.test(main) && /attributeFilter: \["class"\]/.test(main));
});

test("every pop-up over a dimmed backdrop tells a screen reader it is a dialog", () => {
  const dir = new URL("../", import.meta.url), bad = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const L = readFileSync(new URL(f, dir), "utf8").split("\n");
    L.forEach((l, i) => {
      if (!/h\("div", \{ class: "[a-z-]*(-back|scrim)"/.test(l) || /wt-marks-back/.test(l)) return; // wt-marks-back is a strip, not a pop-up
      const win = L.slice(Math.max(0, i - 25), i + 60).join("\n");
      if (!/role: "(alert)?dialog"|"role", "dialog"/.test(win)) bad.push(f + ":" + (i + 1));
    });
  }
  assert.deepEqual(bad, []);
});

test("a dialog is named for a screen reader: unnamed ones after their heading, the palette after what it asks for", () => {
  const ui = readFileSync(new URL("../ui.js", import.meta.url), "utf8"), pal = readFileSync(new URL("../palette.js", import.meta.url), "utf8");
  assert.ok(/addedNodes\) \{[^\n]*nameDialogs\(n\)/.test(ui) && /export function nameDialogs[\s\S]{0,600}setAttribute\("aria-label"/.test(ui));
  assert.ok(/input\.placeholder = [^\n]*\n\s*panel\.setAttribute\("aria-label", input\.placeholder\)/.test(pal));
});

test("a Close button on a sheet that Esc closes says so, like the other sheets", () => {
  for (const f of ["paintexport.js", "paintmode.js"]) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(/"Escape"/.test(s) && !/title: "Close", onclick: \(\) => close\(null\)/.test(s), f);
  }
});

test("the calendar's month row wraps in a narrow window instead of pushing 'This month' off the edge", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/\.cal-nav \{[^}]*flex-wrap: wrap/.test(css));
});

test("the Assistant and Graph pages have a page heading for a screen reader (hidden: they draw their own title)", () => {
  const rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  assert.ok(/h\("h1", \{ class: "sr-only", text: "Assistant" \}\)/.test(rd("aihome.js")));
  assert.ok(/mountGraph\(a, el\); el\.prepend\(h\("h1", \{ class: "sr-only", text: "Graph" \}\)\)/.test(rd("main.js")));
  assert.ok(/\.sr-only \{[^}]*clip-path: inset\(50%\)/.test(rd("styles/app.css")));
});

test("the AI box (Ctrl+Shift+A) is a named dialog, and an empty one sends nothing on a stray Enter", () => {
  const s = readFileSync(new URL("../aiquick.js", import.meta.url), "utf8");
  assert.ok(/class: "aq-pop", role: "dialog", "aria-modal": "true", "aria-label"/.test(s));
  assert.ok(/at = kind === "empty" \? -1 : 0/.test(s));
});

test("a narrow window: the file list takes at most 40% of it, and the title bar follows the same cap", () => {
  const s = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/\.sidebar \{ width: min\(var\(--sidebar-w\), 40vw\)/.test(s));
  assert.equal((s.match(/[^,(]var\(--sidebar-w\)/g) || []).length, 0, "every use of --sidebar-w is capped the same way");
});

test("main.js never says 'copied' before the copy is done: copy-then-toast goes through copyOut, which says 'Could not copy' when it fails", () => {
  const s = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.ok(/^function copyOut\(text, msg\) \{ navigator\.clipboard\.writeText\(text\)\.then\(\(\) => toast\(msg[^\n]*Could not copy/m.test(s));
  assert.equal((s.match(/navigator\.clipboard\.writeText\([^\n]*?\); toast\(/g) || []).length, 0);
});

test("no view says 'copied' before the copy is done: their copy-then-toast goes through app.copyOut", () => {
  for (const f of ["graph.js", "musicview.js", "searchview.js", "sidebar.js", "split.js", "tasksview.js", "vaults.js"]) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.equal((s.match(/clipboard\.writeText\([^\n]*?\); app\.toast\(/g) || []).length, 0, f);
  }
  assert.ok(/^\s+copyOut,$/m.test(readFileSync(new URL("../main.js", import.meta.url), "utf8")));
});

test("video library: its Copy path is named and answers like every other one (app.copyOut, 'Path copied')", () => {
  const s = readFileSync(new URL("../videolib.js", import.meta.url), "utf8");
  assert.ok(s.includes('{ label: "Copy path", icon: "link", run: () => app.copyOut(f.path, "Path copied") }'));
  assert.ok(!s.includes("Copy its path"));
});

test("one name per menu action: the odd twins ('Open in new tab', 'Reveal in sidebar', 'Show in folder', 'Copy the path'...) use the common name", () => {
  const old = ["Open in new tab", "Open in default app", "Show in sidebar", "Reveal in sidebar", "Show in the tree", "Open in Explorer", "Show in folder", "Copy the path", "Copy the name"];
  for (const f of readdirSync(new URL("../", import.meta.url)).filter((x) => x.endsWith(".js"))) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    for (const o of old) assert.ok(!s.includes(`label: "${o}"`), `${f}: ${o}`);
  }
});

test("the Player's Copy name and the Space view's Copy path say what they copied and go through app.copyOut; 'Open in your browser' has one name", () => {
  const rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  assert.ok(rd("musicview.js").includes('app.copyOut((M.online.entry(key) || {}).title || "", "Name copied")'));
  assert.ok(rd("sizes.js").includes('app.copyOut(p, "Path copied")'));
  assert.ok(!rd("webtab.js").includes("Open in your own browser"));
});

test("Ctrl+P names the 'show in the tree' command like the menus do ('Show in the file tree')", () => {
  const s = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.ok(s.includes('{ id: "reveal-sidebar", name: "Show in the file tree"'));
});

test("keys with a click or drag are written one way: Alt+click, Shift+drag (not Alt-click)", () => {
  for (const f of readdirSync(new URL("../", import.meta.url)).filter((x) => x.endsWith(".js"))) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!/\b(Ctrl|Shift|Alt)-(click|drag)\b/.test(s), f);
  }
});

test("the floating bar's Highlight tooltip spaces its shortcut like every other '(Key)' tooltip", () => {
  const s = readFileSync(new URL("../seltools.js", import.meta.url), "utf8");
  assert.ok(s.includes('title: "Highlight (Ctrl+Shift+H)"'));
});

test("the Player fits a narrow pane: toolbar wraps, tabs go icon-only (named by their tooltip)", () => {
  const css = readFileSync(new URL("../styles/media.css", import.meta.url), "utf8");
  const m = css.match(/@container pvlib \(max-width: 520px\) \{([^\n]*)\}/);
  assert.ok(m && /\.pv-tools-main \{ flex-wrap: wrap; \}/.test(m[1]) && /\.pv-tabs \.seg \{ font-size: 0;/.test(m[1]));
  assert.ok(readFileSync(new URL("../musicview.js", import.meta.url), "utf8").includes('role: "tab", title: label,'));
});

test("the Graph's settings panel is never wider than a narrow pane (its fold button stays on screen)", () => {
  const css = readFileSync(new URL("../styles/graph.css", import.meta.url), "utf8");
  assert.ok(/\.gx-panel \{\s*position: absolute;[^}]*width: min\(276px, calc\(100% - 24px\)\)/.test(css));
});

test("desk-break idea chips wrap their text, so a long idea cannot push a narrow pane wide", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/\.db-chips \.seg \{[^}]*white-space: normal;[^}]*height: auto;/.test(css));
});

test("the plugin store's tabs wrap in a narrow pane instead of spilling past it", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/\.ps-tabs \{[^}]*flex-wrap: wrap;/.test(css));
});

test("the Search page's type filter and sort wrap in a narrow pane instead of spilling past it", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/\.sv-right \{[^}]*flex-wrap: wrap;/.test(css));
});

test("the habit week keeps its seven days on screen in a narrow pane (columns tighten)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/@container main \(max-width: 520px\) \{ \.hg-row \{ grid-template-columns: minmax\(48px, 1fr\)/.test(css));
});

test("light theme: accent-coloured words use the darker --accent-text (amber on white was 2.1:1)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  for (const sel of [".daily-ex.is-new", ".hg-streak.is-on", ".dx-cat.is-on"]) assert.ok(new RegExp(sel.replace(/\./g, "\\.") + " \\{[^}]*color: var\\(--accent-text\\)").test(css), sel);
  assert.ok(/\.area-rank \{[^}]*color: var\(--accent-text\); \}/.test(css));
  assert.ok(css.includes(':root[data-theme="light"] .pomo-face:not(.is-break) .pomo-phase { color: var(--accent-text); }'));
  assert.ok(readFileSync(new URL("../styles/assistant.css", import.meta.url), "utf8").includes(".ai-chip.is-on { color: var(--accent-text);"));
});

test("the break card in the window: its corner resizes it, its hover panel and the menus lie over it", () => {
  const db = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const z = (sel) => Number(new RegExp("^" + sel.replace(/[.#]/g, "\\$&") + " \\{[^}]*z-index: (\\d+)", "m").exec(css)[1]);
  assert.ok(z(".db-tip") > z("#corner-cards") && z(".menu") > z("#corner-cards"));
  assert.ok(db.includes('app.setSetting("deskCardZoom"') && css.includes(".db-grip {"));
  // two quick clicks on the numbers wait for each other, or the second undoes the first
  assert.ok(db.includes("changing = changing.then(() => changeNow(fn))"));
});

test("desktop break card: work/break minutes in its gear, and Back to what was open", () => {
  const pop = readFileSync(new URL("../breakpop.js", import.meta.url), "utf8");
  const db = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.ok(pop.includes('send({ cmd: "mins", key, value: v })') && pop.includes('send({ cmd: "back" })'));
  assert.ok(db.includes('c === "mins"') && db.includes('c === "back"') && db.includes("pomo_break_mins * 60000"));
  assert.ok(main.includes("app.here = ") && main.includes("app.goTo = "));
  const html = readFileSync(new URL("../breakpop.html", import.meta.url), "utf8");
  assert.ok(html.includes('id="back"'));
  // the card is measured apart from its window (so it can get shorter again) and zooms with it
  assert.ok(html.includes("#card.is-measured") && html.includes("zoom: var(--z, 1)") && pop.includes("natural()") && !pop.includes("scrollHeight"));
});

test("plugin store: two cards across in a normal pane, no '0 GitHub stars', Leonote's maker marked", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../plugins.js", import.meta.url), "utf8");
  assert.ok(css.includes("minmax(min(100%, 270px), 1fr)"));
  assert.ok(js.includes("e.stars > 0 ?") && js.includes('class: "ps-maker"'));
});

test("break cards: reps, seconds and minutes are pill steppers that can be changed, also on the desktop card; plugin store footer is two tidy cards", () => {
  const dk = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  const bp = readFileSync(new URL("../breakpop.js", import.meta.url), "utf8");
  const pl = readFileSync(new URL("../plugins.js", import.meta.url), "utf8");
  assert.ok(dk.includes("dbStep({") && dk.includes('c === "num"'));
  assert.ok(bp.includes('cmd: "num"') && bp.includes('unit: "min"'));
  assert.ok(pl.includes('class: "ps-foot"') && pl.includes("What the marks mean"));
});

test("the Timer's Work/Break minutes use the same pill as the break cards, with icon - and +", () => {
  const f = readFileSync(new URL("../focus.js", import.meta.url), "utf8");
  const d = readFileSync(new URL("../dbstep.js", import.meta.url), "utf8");
  assert.ok(f.includes('h("span", { class: "db-step" }, stepBtn(-1'));
  assert.ok(d.includes('btn(-step, "minus"'));
});

test("water line: 'No water logged yet' instead of '0 glasses of water · 0 l', glass size in the pill", () => {
  const d = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  assert.ok(d.includes('"No water logged yet"') && d.includes('unit: "ml", step: 50'));
});

test("break cards: a number changed on a card becomes that exercise's default for next time", () => {
  const d = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  assert.ok(d.includes("const tweak = ") && d.includes("onSet: (v) => tweak(b.id, key, v)") && d.includes("tweak(p.id, p.key, p.value)"));
});

test("exercise right-click: 'Make … its default' only when the numbers are not already it; weight changes are remembered", () => {
  const d = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  assert.ok(d.includes('tweak(b.id, "w", 10)') && d.includes("has.reps === (b.reps || 0)") && !d.includes("right-click: make it the default"));
});

test("light theme: the store's Verified / Verified before tags use the darker accent text (were 1.9:1 on white)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".plugin-tag.is-good { color: var(--accent-text); }") && css.includes(".plugin-tag.is-trusted { color: color-mix(in srgb, var(--accent-text)"));
});

test("light theme: today's habit day, today's bar label, XP earned, the streak, the current rank and the graph mode button use darker text (were 1.4-2.2:1 on white)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const g = readFileSync(new URL("../styles/graph.css", import.meta.url), "utf8");
  assert.ok(css.includes(".hg-day.is-today b { color: var(--accent-text); }") && css.includes(".bar-col.is-today .bar-label { color: var(--accent-text); }") && css.includes(".lv-earn b { color: var(--accent-text);"));
  assert.ok(css.includes(':root[data-theme="light"] .lv-streak b {') && css.includes(':root[data-theme="light"] .lv-rank.is-on {'));
  assert.ok(g.includes(".gx-mode-btn.is-on { background: var(--surface-2, var(--surface)); color: var(--accent-text, var(--accent));"));
});

test("dark theme: the 'level N' line under the current rank uses the brighter grey (was 2.7:1 on the rank's tinted chip)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".lv-rank.is-on small { color: var(--text-2); }"));
});

test("store Themes tab: categories - 'Theme colours' (the sets) first, 'Accent colours' (the same grid as Settings) at the bottom; a long accent name stays on one line", () => {
  const p = readFileSync(new URL("../plugins.js", import.meta.url), "utf8");
  const t = readFileSync(new URL("../themes.js", import.meta.url), "utf8");
  const s = readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(p.includes('text: "Theme colours" }') && p.includes('text: "Accent colours" }') && p.includes("accentGrid(app)"));
  assert.ok(t.includes("export function accentGrid(") && s.includes("accentGrid(app, paint)") && !s.includes("function accents("));
  assert.ok(css.includes(".accent-pick span { flex: 1; min-width: 0; white-space: nowrap;") && !css.includes(".accent-pick { flex-wrap: wrap; }"));
});

test("in-app break card: a gear opens Work/Break minutes and its two switches in place of the list; a move's numbers sit under its name instead of cutting it; Report right-clicks like GitHub (data-url)", () => {
  const d = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  const p = readFileSync(new URL("../plugins.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(d.includes('class: "icon-btn db-gear"') && d.includes('class: "db-prefs"') && d.includes("const setMins = (which, value)") && d.includes("const key = setMins(p.key, p.value);"));
  assert.ok(css.includes(".db-card .db-row:not(.bp-mins):has(.db-step) .db-name { flex: 1 1 auto; max-width: calc(100% - 64px); }"), "the gear's Work/Break rows stay on one line");
  assert.ok(p.includes("dataset: { url: e.report }"));
});

test("names follow the store's categories: Ctrl+P says 'theme colours and accent colours'; Settings calls a store set 'your theme colours'", () => {
  const m = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const s = readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.ok(m.includes('name: "Themes: theme colours and accent colours"') && s.includes("(your theme colours) sets its own accent"));
});

test("store marks (Leonote's maker, Verified...) never break inside a narrow card", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".ps-maker, .plugin-tag { white-space: nowrap; display: inline-block; }"));
});

test("the break card's open gear and title icon use --accent-text, so they stay visible in light themes", () => {
  assert.ok(readFileSync(new URL("../styles/app.css", import.meta.url), "utf8").includes(".db-card-head > .ico { width: 15px; height: 15px; color: var(--accent-text); }"));
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".db-gear.is-on { color: var(--accent-text); background: var(--accent-wash); }"));
});

test("light themes draw accent icons in the darker accent text colour (one rule for the ~50 icon styles)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(':root[data-theme="light"] .ico { --accent: var(--accent-text); }'));
});

test("pressed icon buttons (add-ons, Assistant threads) use --accent-text, readable in light themes", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".set-addon .icon-btn.is-on { color: var(--accent-text);") && css.includes(".aih-threads .icon-btn.is-on { color: var(--accent-text);"));
});

test("Timer's level line keeps the rank's icon and name together, so a narrow window does not split 'Apprentice II' from its icon", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../focus.js", import.meta.url), "utf8");
  assert.ok(css.includes(".level-rank { flex-wrap: wrap; white-space: nowrap; }") && js.includes('h("span", { class: "level-rank-name" }, icon(rank.icon), rank.name)'));
});

test("a narrow calendar month tightens its headings and cells so Sunday is not cut off", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".cal-month { container-type: inline-size; }") && css.includes("@container (max-width: 420px) { .cal-dow > div { padding: 8px 2px;"));
});

test("Fit's '+ Exercise / Block / A program' row wraps whole buttons in a narrow window instead of pushing the cards wider", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".fit-add-row { display: flex; flex-wrap: wrap;") && css.includes(".fit-add-row .fit-add-ex { white-space: nowrap; }"));
});

test("the Workspace room's 'Make a folder a workspace' button grows when its words wrap in a narrow window", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".room-first .btn { white-space: normal; height: auto; min-height: 30px; padding-block: 5px; text-align: center; }"));
});

test("the status bar's view-mode buttons shrink with an ellipsis in a narrow window instead of running off its edge", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".statusbar > .sb-mode { display: block; flex: 0 1 auto; min-width: 26px; overflow: hidden; text-overflow: ellipsis;"));
});

test("the narrow player hides its never-shown peek bar, whose wide-layout margins stuck past the window's edge", () => {
  const css = readFileSync(new URL("../styles/media.css", import.meta.url), "utf8");
  assert.ok(css.includes("@container (max-width: 720px) { .pv-now > .pv-peek { display: none; } }"));
});

test("the music library's narrow toolbar follows the library column's own width, not the whole pane's", () => {
  const css = readFileSync(new URL("../styles/media.css", import.meta.url), "utf8");
  assert.ok(css.includes(".pv-lib { container: pvlib / inline-size; }") && css.includes("@container pvlib (max-width: 520px) { .pv-head"));
});

test("the Web view's add-a-page row wraps in a narrow pane instead of pushing Add off screen", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".web-add { flex-wrap: wrap; }") && css.includes(".web-add .is-wide { flex: 1 1 160px; }") && css.includes("minmax(min(260px, 100%), 1fr)"));
});

test("the Phone view's grids fit a narrow pane (columns never wider than the pane)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".ph-grid.is-top { grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr)); }") && css.includes("minmax(min(var(--ph-tile, 150px), 100%), 1fr)"));
});

test("no auto-fill grid forces a column wider than a narrow pane (minmax(min(Npx, 100%), 1fr))", () => {
  const dir = new URL("../styles/", import.meta.url);
  const bad = readdirSync(dir).filter((f) => f.endsWith(".css")).flatMap((f) => (readFileSync(new URL(f, dir), "utf8").match(/repeat\(auto-f\w+, minmax\(\d{3}px, 1fr\)\)/g) || []).map((m) => f + ": " + m));
  assert.deepEqual(bad, []);
});

test("the plugin store's 'What the marks mean' rows wrap (mark above words) in a narrow pane", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".ps-legend-row { display: flex; flex-wrap: wrap;") && css.includes(".ps-legend-row > span:last-child { flex: 1 1 150px; min-width: 0; }") && css.includes(".ps-legend-row > .ps-legend-mark { flex: 0 0 104px; }"));
});

test("the break settings card stays inside a narrow pane: switch words wrap, choices and chips never wider than the row", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".db-panel > .card-head .pomo-opt { white-space: normal; min-width: 0; }") && css.includes(".db-opt > .db-chips, .db-opt > .segmented { min-width: 0; max-width: 100%; }") && css.includes(".db-opt > .segmented { flex-wrap: wrap; height: auto; }") && css.includes(".db-water { flex-wrap: wrap; max-width: 100%; }"));
});

test("the Timer's level card shrinks its badge and rank name in a narrow pane so the name stays inside", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".lv-host { container-type: inline-size; }") && css.includes("@container (max-width: 360px) { .lv-top { gap: 12px; } .lv-level { width: 64px;"));
});

test("Disk space keeps its header buttons and its Map switch inside a narrow pane", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".sz-head { flex-wrap: wrap; row-gap: 6px; }") && css.includes(".sz-bar { flex-wrap: wrap; row-gap: 6px; }") && css.includes(".sz-bar > .segmented { max-width: 100%; flex-wrap: wrap; height: auto; }"));
});

test("the graph panel's head cuts its counts short in a narrow pane and keeps the fold button", () => {
  const css = readFileSync(new URL("../styles/graph.css", import.meta.url), "utf8");
  assert.ok(css.includes(".gx-head > * { flex: none; }") && css.includes(".gx-head > .gx-stats { flex: 0 1 auto; }") && /\.gx-stats \{[^}]*min-width: 0; overflow: hidden; text-overflow: ellipsis;/.test(css));
});

test("a narrow Music library puts an album's title and Play / Shuffle below the cover when they do not fit beside it", () => {
  const css = readFileSync(new URL("../styles/media.css", import.meta.url), "utf8");
  assert.ok(css.includes("@container pvlib (max-width: 520px) { .pv-album { flex-wrap: wrap; row-gap: 8px; } .pv-album-meta { flex: 1 1 150px; }"));
});

test("a narrow Music library floats a row's hover buttons over its end, so the song name keeps the room", () => {
  const css = readFileSync(new URL("../styles/media.css", import.meta.url), "utf8");
  assert.ok(css.includes("@container pvlib (max-width: 520px) { .pv-row { position: relative; } .pv-row > .pv-r-pill { position: absolute; right: 8px;"));
});

test("in a narrow pane the habits heatmap shrinks its 20 weeks to fit instead of hiding this week off the edge", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".heat-card { container-type: inline-size; }") && css.includes("@container (max-width: 340px) { .heat { grid-template-rows: repeat(7, auto); grid-auto-columns: minmax(0, 1fr); overflow: visible; }"));
});

test("the break options card keeps its choices inside a narrow pane: one shrinkable column, wrapping choices, switches at full size", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".db-opts { grid-template-columns: minmax(0, 1fr); }") && css.includes(".db-opt > .segmented > .seg { white-space: normal;") && css.includes(".db-panel .switch { flex: none; }"));
});

test("switches never shrink, and the timer's Work / Break labels widen for longer words instead of spilling", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/^\.switch \{ width: 36px; height: 21px; flex: none;/m.test(css) && /^\.step-label \{[^}]*min-width: 42px;/m.test(css) && !/^\.step-label \{[^}]*[^-]width: 42px/m.test(css));
});

test("long labels wrap in the graph panel's wide buttons, and the 14-day focus chart's columns can shrink (Japanese)", () => {
  const app = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const graph = readFileSync(new URL("../styles/graph.css", import.meta.url), "utf8");
  assert.ok(app.includes(".focus-chart { display: grid; grid-template-columns: repeat(14, minmax(0, 1fr));") && /\.gx-btnrow \.gx-chip \{[^}]*min-width: 0; white-space: normal;/.test(graph));
});

test("Spanish/Portuguese at narrow width: break segment choices never shrink below a word, graph pairs stack when they do not fit", () => {
  const app = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const graph = readFileSync(new URL("../styles/graph.css", import.meta.url), "utf8");
  assert.ok(app.includes(".db-opt > .segmented > .seg { white-space: normal; max-width: 100%;") && graph.includes(".gx-pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 96px), 1fr));"));
});

test("a Settings category name breaks a too-long word instead of spilling out of its row", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(/^\.set-cat-name \{[^}]*overflow-wrap: break-word;/m.test(css));
});

test("the Quick new panel (right-click +) keeps its 19 view icons and 'opens where' choices inside, and the Studio library bar wraps", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.ok(css.includes(".nt-pop { max-width: calc(100vw - 16px); }") && css.includes(".nt-views { flex-wrap: wrap; }") && css.includes(".nt-where { flex-wrap: wrap; row-gap: 4px; }") && css.includes(".pt-lib-bar { flex-wrap: wrap; row-gap: 8px; }"));
});

test("the calendar's weekday row switches to one-letter names when narrow (Polish 'NIEDZ.' overflowed its column)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../calendarview.js", import.meta.url), "utf8").replace(/\r/g, "");
  assert.ok(css.includes(".cal-dow .dow-n { display: none; }") && css.includes("@container (max-width: 420px) { .cal-dow .dow-s { display: none; } .cal-dow .dow-n { display: inline; } }"));
  assert.ok(js.includes('weekday: "narrow"'));
});

test("the calendar opens on the month and day last looked at (kept on this computer)", () => {
  const js = readFileSync(new URL("../calendarview.js", import.meta.url), "utf8").replace(/\r/g, "");
  assert.ok(js.includes('const KEEP = "leonote.cal.at"') && /function paintMonth\(\) \{\n\s+remember\(\);/.test(js) && /function paintSel\(keepFound = false\) \{\n\s+remember\(\);/.test(js));
  assert.ok(/let ym = \/\^\\d\{4\}-\\d\\d\$\/\.test\(kept\.ym\)/.test(js), "a damaged value falls back to this month");
});

test("the small window hands the break to the desktop card", () => {
  const db = readFileSync(new URL("../deskbreak.js", import.meta.url), "utf8");
  assert.ok(db.includes('if (k === "compact") toSide();') && db.includes("const unseen = S.compact || await"));
  assert.ok(db.includes("if (pop && !S.compact) popClose();"), "a click on the small window leaves the desktop card up");
});

test("a phone's calendar draws more weeks without moving the scroll place (iOS stops a swipe when it moves)", () => {
  const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../calendarview.js", import.meta.url), "utf8").replace(/\r/g, "");
  const row = js.match(/const ROW = (\d+)/)[1];
  assert.ok(css.includes(`.is-phone .cal-scroll .cal-grid { grid-auto-rows: ${row}px; }`), "the script and the style agree on a week's height");
  const phone = js.slice(js.indexOf("if (fixed) {\n        if (!base"), js.indexOf("let row = 0;"));
  assert.ok(phone.length > 100 && !/scrollTop\s*[+-]?=[^=]/.test(phone) && js.includes("if (scroller.scrollTop !== keep) scroller.scrollTop = keep;"));
});
