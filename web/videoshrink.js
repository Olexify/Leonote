// "Compress" on a video, wherever it is right-clicked: a menu of sizes, what
// becomes of the original, the work with its progress, and the swap. With
// ffmpeg here it makes the copy (an MP4, in the background, usually faster
// than the video plays); without it the page plays the video once and records
// it (videopack.js).
import { h, dirname } from "./util.js";
import { icon } from "./icons.js";
import { menu, askDialog } from "./ui.js";
import { VIDEO_PRESETS, canPackVideo, packVideo } from "./videopack.js";
import { fmtSize } from "./fileview.js";

const CRF = { small: 27, balanced: 25, high: 23, full: 22 };
const howOf = (preset) => ({ short: VIDEO_PRESETS[preset].height, crf: CRF[preset], fps: 0, sound: 160, slow: false });
/** Custom…: every choice by hand, starting from the last one. Resolves what ffmpeg is told, or null. */
async function askHow(app, name) {
  const v = { ...howOf("balanced"), ...app.settings.videoCustom };
  const a = await askDialog("Compress it your way", [
    { key: "short", label: "Size", value: v.short, options: [[100000, "As it is"], [2160, "2160p (4K)"], [1440, "1440p"], [1080, "1080p"], [720, "720p"], [480, "480p"], [360, "360p"], [240, "240p"]] },
    { key: "crf", label: "Picture quality", value: v.crf, options: [[18, "Very high, a big file"], [21, "High"], [25, "Good"], [28, "Lower, a small file"], [32, "Low, the smallest file"]] },
    { key: "fps", label: "Frames a second, at most", value: v.fps, options: [[0, "As it is"], [60, "60"], [30, "30"], [24, "24"], [15, "15 (screen recordings, slides)"]] },
    { key: "sound", label: "Sound", value: v.sound, options: [[160, "Good"], [112, "Smaller"], [64, "Speech only, mono"], [0, "No sound"]] },
    { key: "slow", label: "Time to take", value: v.slow ? 1 : 0, options: [[0, "Normal"], [1, "Slower, for a smaller file"]] },
  ], { ok: "Compress", text: name });
  if (!a) return null;
  const how = { short: +a.short, crf: +a.crf, fps: +a.fps, sound: +a.sound, slow: a.slow === "1" };
  app.setSetting("videoCustom", how);
  return how;
}
let job = null; // one at a time, whatever is on screen
const base = (p) => p.slice(p.lastIndexOf("/") + 1);
const stem = (n) => (n.lastIndexOf(".") > 0 ? n.slice(0, n.lastIndexOf(".")) : n);

/** What happens to the original: "keep", "trash" or "forever" (only where the copy can be checked: with ffmpeg). */
export const originalFate = (app, ffmpeg) => {
  const v = app.settings.videoOriginal || "keep";
  return v === "forever" && !ffmpeg ? "trash" : v;
};

/** Does a video project of the vault use this file? One that can't be read counts as yes: the original then stays. */
async function inProject(app, path) {
  const name = JSON.stringify(path).slice(1, -1).toLowerCase();
  for (const f of app.vault.files.values()) {
    if (!/\.leovideo$/i.test(f.path)) continue;
    try {
      const r = await fetch(app.host.assetUrl(f.path), { cache: "no-store" });
      if (!r.ok || (await r.text()).toLowerCase().includes(name)) return true;
    } catch { return true; }
  }
  return false;
}

/**
 * The copy `out` takes the place of `path`: its name, its links, and the original goes where `fate` says.
 * Resolves { path, stays } - `stays` says why the original was left alone, when it was.
 */
export async function swapIn(app, path, out, fate) {
  if (fate === "keep") return { path: out };
  if (app.flushAll) await app.flushAll(); // what is typed but not saved yet has its links moved too
  if (await inProject(app, path)) return { path: out, stays: "a video project uses it" };
  const mode = fate === "forever" ? "forever" : undefined;
  const dir = dirname(path);
  const want = (dir ? dir + "/" : "") + stem(base(path)) + out.slice(out.lastIndexOf("."));
  if (app.media) app.media.dispose(path);
  if (want.toLowerCase() === path.toLowerCase()) {
    try { await app.vault.trashFile(path, mode); } catch (e) { return { path: out, stays: String(e && e.message || e) }; }
    try { await app.vault.renameFile(out, path); } catch { await app.vault.relinkFile(path, out); return { path: out }; }
    if (app.fileChanged) app.fileChanged(path);
    return { path };
  }
  let to = out;
  if (![...app.vault.files.keys()].some((p) => p.toLowerCase() === want.toLowerCase())) {
    try { await app.vault.renameFile(out, want); to = want; } catch { /* it keeps the name it has */ }
  }
  await app.vault.relinkFile(path, to);
  if (app.vault.usedIn(path).length) return { path: to, stays: "a note still shows it" };
  try { await app.vault.trashFile(path, mode); } catch (e) { return { path: to, stays: String(e && e.message || e) }; }
  return { path: to };
}

/** `at`: { anchor } or { x, y }. `onDone(path)` hears the finished file. */
export async function videoMenu(app, path, at, { onDone } = {}) {
  if (job) return app.toast(`Already compressing ${job.name}`);
  const phone = document.documentElement.classList.contains("is-phone");
  const tools = app.host.onlineTools && !phone ? await app.host.onlineTools().catch(() => ({})) : {};
  const ffmpeg = !!(tools && tools.ffmpeg);
  if (!ffmpeg && !canPackVideo()) return app.toast("This system can't re-encode video here", { kind: "error" });
  const again = () => videoMenu(app, path, at, { onDone });
  const fate = originalFate(app, ffmpeg);
  const choice = (v, label, ico) => ({ label, icon: ico, checked: fate === v, run: () => { app.setSetting("videoOriginal", v); again(); } });
  const size = (app.vault.files.get(path) || {}).size;
  menu(at.x || 0, at.y || 0, [
    { header: size ? `Make this video smaller · now ${fmtSize(size)}` : "Make this video smaller", plain: true },
    ...Object.entries(VIDEO_PRESETS).map(([k, p]) => ({ label: p.label, icon: "shrink", run: () => run(app, path, k, ffmpeg && howOf(k), fate, onDone) })),
    ffmpeg ? { label: "Custom…", icon: "settings", run: async () => { const how = await askHow(app, base(path)); if (how) run(app, path, null, how, fate, onDone); } } : null,
    "sep",
    { header: "The original, once the copy is done", plain: true },
    choice("keep", "Keep both", "copy"),
    choice("trash", "Move it to the trash", "undo"),
    ffmpeg ? choice("forever", "Delete it for good, space back at once", "trash") : null,
    "sep",
    ffmpeg ? { header: "Runs in the background, the copy is an MP4", plain: true } : { header: "Takes about as long as the video plays", plain: true },
    !ffmpeg && !phone && app.host.toolInstall ? { label: "Faster and with more choices, with ffmpeg…", icon: "download", run: async () => { const { ensureTool } = await import("./tools.js"); if (await ensureTool(app, "ffmpeg", "Compressing in the background")) again(); } } : null,
  ].filter(Boolean), at.anchor ? { anchor: at.anchor } : undefined);
}

/** `how`: what ffmpeg is told; without it the page records the video at `preset`. */
async function run(app, path, preset, how, fate, onDone) {
  if (job) return app.toast(`Already compressing ${job.name}`);
  const name = base(path);
  const ctl = new AbortController();
  const bar = h("i", { class: "vp-fill" });
  const label = h("span", { text: `Compressing ${name}…` });
  const chip = h("div", { class: "saved-chip vp-chip", role: "status" }, icon("shrink"), label, h("span", { class: "vp-bar" }, bar),
    h("button", { class: "saved-undo", onclick: () => ctl.abort() }, "Cancel"));
  document.body.append(chip);
  requestAnimationFrame(() => chip.classList.add("is-in"));
  job = { name };
  const on = (p) => { bar.style.width = (p * 100).toFixed(1) + "%"; label.textContent = `Compressing ${name} · ${Math.round(p * 100)}%`; };
  const compact = () => app.toast(`${name} is already compact - the copy wasn't smaller, so nothing was saved`, { ms: 5000 });
  try {
    const before = (app.vault.files.get(path) || {}).size || 0;
    let out, after;
    if (how) {
      const r = await app.host.videoSqueeze(path, how, on, ctl.signal);
      if (r.kept) return compact();
      out = r.path; after = r.after;
    } else {
      const blob = await packVideo(app.host.assetUrl(path), { preset, signal: ctl.signal, onProgress: on });
      if (before && blob.size >= before * 0.95) return compact();
      const dir = dirname(path);
      out = await app.host.importFile(`${dir ? dir + "/" : ""}${stem(name)} (compressed).webm`, blob);
      after = blob.size;
    }
    app.vault.putFile({ path: out, size: after, mtime: Date.now(), kind: "media" });
    const r = await swapIn(app, path, out, fate);
    if (onDone) onDone(r.path, fate);
    const pct = before ? ` (−${Math.round((1 - after / before) * 100)}%)` : "";
    const open = { label: "Open", run: () => app.openFile(r.path) };
    if (r.stays) app.toast(`${base(r.path)} is ${fmtSize(after)}. The original stays: ${r.stays}`, { ms: 12000, action: open });
    else app.toast(`${fmtSize(before)} → ${fmtSize(after)}${pct} · ${base(r.path)}`, { ms: 9000, action: open });
  } catch (e) {
    if (ctl.signal.aborted) app.toast("Compression cancelled", { ms: 1800 });
    else app.toast("Could not compress the video: " + (e && e.message ? e.message : e), { kind: "error" });
  } finally {
    job = null;
    chip.classList.remove("is-in");
    setTimeout(() => chip.remove(), 250);
  }
}
