// A break's card on the desktop (breakpop.html) while Leonote is minimized or in the tray: the in-app break card, in a
// small window of its own. The main window sends what the break asks for, with the app's theme and accent, so it looks
// like Leonote does right now; a click ticks one off there. The window is as tall as what it shows; dragging its corner
// makes the whole card bigger or smaller, text and all (its width is kept for the next break). A line along the bottom
// runs down to when it goes.
import { icon } from "./icons.js";
import { dbStep } from "./dbstep.js";

const T = window.__TAURI__;
const $ = (id) => document.getElementById(id);
const send = (p) => T.event.emitTo("main", "breakpop:cmd", p);
const win = T.window.getCurrentWindow();
const BASE = 320; // the width the card is drawn at; a wider window zooms it
let z = 0; // the zoom, from the window's width when it opens
let want = null; // the size asked for last
let dragging = false, sizing = null;
let run = 0;
let prefs = {}, showPrefs = false, back = ""; // the card's own settings, and whether its gear has them open

let headIco = icon("dumbbell");
$("ico").replaceWith(headIco);
$("settings").append(icon("settings"));
$("close").append(icon("x"));

// the height of everything on the card at its own size (zoom 1), whatever the window is now
function natural() {
  const c = $("card");
  c.classList.add("is-measured");
  const h = Math.ceil(c.getBoundingClientRect().height);
  c.classList.remove("is-measured");
  return h;
}
const tallest = () => Math.max(200, screen.availHeight - 16);
// one size at a time; the newest asked for while one is on its way goes next
function setSize() {
  const h = natural();
  document.body.style.setProperty("--z", String(z));
  want = { w: Math.round(BASE * z), h: Math.min(tallest(), Math.max(100, Math.ceil(h * z))) };
  if (sizing) return sizing;
  sizing = (async () => {
    for (let sent = null; sent !== want;) { sent = want; await win.setSize(new T.window.LogicalSize(sent.w, sent.h)).catch(() => {}); }
    sizing = null;
  })();
  return sizing;
}
const zoomTo = (v) => { z = Math.min(2.5, Math.max(0.75, v)); };
async function fit() {
  if (dragging) return;
  if (!z) zoomTo(innerWidth / BASE);
  await setSize();
  if (!dragging) send({ cmd: "place" }); // low on the screen: Leonote moves it up so its bottom shows
}
// resized by a window edge instead of the grip: the card takes that size, then the height it needs
let settle = 0;
addEventListener("resize", () => {
  clearTimeout(settle);
  settle = setTimeout(() => {
    if (!want || dragging) return;
    const dw = Math.abs(innerWidth - want.w) > 2, dh = Math.abs(innerHeight - want.h) > 2;
    if (!dw && !dh) return;
    zoomTo(dw ? innerWidth / BASE : innerHeight / natural());
    fit();
  }, 200);
});
function clock(endAt) {
  clearTimeout(run);
  if (!endAt) { $("clock").hidden = true; return; }
  $("clock").hidden = false;
  const total = Math.max(1, endAt - Date.now());
  const tick = () => {
    const left = Math.max(0, endAt - Date.now());
    $("clockFill").style.width = `${(left / total) * 100}%`;
    if (left > 0) run = setTimeout(tick, 1000); // once a second is enough for a thin line
  };
  tick();
}
// the app's look as it is now: light or dark, the accent and the other settings kept on its root
function look(l) {
  if (!l) return;
  const root = document.documentElement;
  if (l.theme) root.dataset.theme = l.theme;
  if (typeof l.style === "string") root.setAttribute("style", l.style);
}
function paint(st) {
  if (!st) return;
  look(st.look);
  $("title").textContent = st.title || "Break";
  const items = st.items || [];
  const eyes = items.length > 0 && items.every((it) => it.kind === "eyes"); // a minute for the eyes: an eye, else a dumbbell
  const next = icon(eyes ? "eye" : "dumbbell");
  headIco.replaceWith(next);
  headIco = next;
  $("list").replaceChildren(...(st.items || []).map((it) => {
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: !!it.done });
    box.setAttribute("aria-label", it.name || "");
    box.onclick = (e) => e.preventDefault(); // the row decides; the tick comes back from the app
    const name = Object.assign(document.createElement("span"), { className: "db-name", textContent: it.name || "" });
    // an exercise: its numbers can be changed here (what to do, or once ticked what you did); anything else just says them
    const STEP = { reps: 1, dur: 5, w: 2.5 };
    const nums = it.kind === "move" ? ["reps", "dur", "w"].filter((k) => it[k] > 0).map((k) => dbStep({ value: it[k], unit: k === "reps" ? "reps" : k === "dur" ? "s" : it.unit, step: STEP[k], max: k === "dur" ? 3600 : 999,
      label: `${it.name}: ${{ reps: "Reps", dur: "Seconds", w: "Weight" }[k]}`, onSet: (v) => send({ cmd: "num", id: it.id, key: k, value: v }) })) : [];
    const sub = nums.length ? nums : [Object.assign(document.createElement("span"), { className: "db-sub", textContent: it.sub || "" })];
    const row = document.createElement("div");
    row.className = "db-row" + (it.done ? " is-done" : "");
    row.tabIndex = 0;
    row.setAttribute("role", "checkbox");
    row.setAttribute("aria-checked", String(!!it.done));
    row.append(box, icon(it.kind === "eyes" ? "eye" : it.kind === "water" ? "drop" : it.kind === "habit" ? "flame" : "dumbbell"), name, ...sub);
    const tick = () => send({ cmd: "tick", id: it.id, done: !it.done });
    row.onclick = tick;
    row.onkeydown = (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); tick(); } };
    return row;
  }));
  if (st.fast !== undefined) drawFast(st.fast);
  if (st.prefs) prefs = st.prefs;
  if (st.back !== undefined) back = st.back || "";
  drawPrefs();
  if (st.endAt !== undefined) clock(st.endAt);
  requestAnimationFrame(fit);
}
// the fast running now, and the button that starts or ends one (for someone who fasts)
let fast = null;
function drawFast(f) {
  fast = f;
  const el = $("fast");
  el.hidden = !f || showPrefs;
  if (!f) return;
  el.classList.toggle("is-on", f.on);
  el.style.setProperty("--p", f.pct + "%");
  const b = Object.assign(document.createElement("button"), { className: "btn btn-sm", textContent: f.on ? "End it" : "Start" });
  b.onclick = () => send({ cmd: "fast" });
  el.replaceChildren(icon("clock"), Object.assign(document.createElement("span"), { className: "db-name", textContent: f.label }),
    Object.assign(document.createElement("span"), { className: "db-sub", textContent: f.sub }), b);
}
// the gear: this card's settings, on the card - changed here, kept by Leonote (Timer page, the same switches)
function drawPrefs() {
  $("list").hidden = showPrefs;
  $("prefs").hidden = !showPrefs;
  $("fast").hidden = !fast || showPrefs;
  $("settings").classList.toggle("is-on", showPrefs);
  $("open").textContent = showPrefs ? "All break settings in Leonote" : "Open Leonote";
  // back to what was open when the break began, else nothing to go back to
  $("back").hidden = showPrefs || !back;
  $("back").textContent = back ? "Back to " + back : "";
  $("back").title = back ? "Leonote opens where you were: " + back : "";
  if (!showPrefs) return;
  $("prefs").replaceChildren(...[["work", "Work", 180, "How long a focus block runs"], ["brk", "Break", 60, "How long a break runs - and this card with it"]].map(([key, label, max, hint]) => {
    const row = document.createElement("div");
    row.className = "db-row bp-mins";
    row.title = hint;
    row.append(Object.assign(document.createElement("span"), { className: "db-name", textContent: label }),
      dbStep({ value: Number(prefs[key]) || 1, unit: "min", min: 1, max, label: label + ", minutes", onSet: (v) => { prefs[key] = v; send({ cmd: "mins", key, value: v }); } }));
    return row;
  }), ...[["voice", "Say it out loud"], ["stay", "Keep it until closed"], ["pop", "On the desktop when Leonote is hidden"]].map(([key, label]) => {
    const on = !!prefs[key];
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: on });
    box.onclick = (e) => e.preventDefault();
    const row = document.createElement("div");
    row.className = "db-row";
    row.tabIndex = 0;
    row.setAttribute("role", "switch");
    row.setAttribute("aria-checked", String(on));
    row.append(box, Object.assign(document.createElement("span"), { className: "db-name", textContent: label }));
    const flip = () => { prefs[key] = !on; drawPrefs(); send({ cmd: "set", key, value: !on }); };
    row.onclick = flip;
    row.onkeydown = (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } };
    return row;
  }));
}
T.event.listen("breakpop:show", (e) => paint(e.payload)).then(() => send({ cmd: "hello" }));
$("close").onclick = () => { send({ cmd: "closed" }); win.close(); };
addEventListener("keydown", (e) => { if (e.key === "Escape") $("close").onclick(); });
$("settings").onclick = () => { showPrefs = !showPrefs; drawPrefs(); requestAnimationFrame(fit); };
$("open").onclick = () => send({ cmd: showPrefs ? "settings" : "open" });
$("back").onclick = () => send({ cmd: "back" });
$("head").addEventListener("mousedown", (e) => { if (e.button === 0 && !e.target.closest("button")) win.startDragging(); });
// the corner: the card grows and shrinks as one piece, its top left staying put
$("grip").addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  const grip = $("grip"), h = natural(), ox = innerWidth - e.clientX, oy = innerHeight - e.clientY;
  dragging = true;
  grip.setPointerCapture(e.pointerId);
  const move = (m) => {
    zoomTo(Math.min(tallest() / h, ((m.clientX + ox) * BASE + (m.clientY + oy) * h) / (BASE * BASE + h * h)));
    setSize();
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("lostpointercapture", () => { grip.removeEventListener("pointermove", move); dragging = false; fit(); }, { once: true });
});
