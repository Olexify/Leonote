// The video editor is not in the package: it is one file of ours (videoedit.js and its two helpers, built by
// web/build.mjs), fetched on a click and kept in ~/.leonote/addons. This build knows its SHA-256, and videoaddon.rs
// hands over nothing else - so it can run as part of Leonote, where a plugin runs in a locked box.
// A project (.leovideo) stays the user's file with or without it, and the AI's video tools do not need it.

import { h, plainError } from "./util.js";
import { icon } from "./icons.js";

/** { sha, size } of the editor that belongs to this build. */
export const PIN = typeof __VIDEO_ADDON__ === "undefined" ? { sha: "", size: 0 } : __VIDEO_ADDON__;
export const VIDEO_PROJECT = /\.leovideo$/i;
const PICS = "https://raw.githubusercontent.com/Olexify/leonote-olexify-plugins/HEAD/video-editor/";
export const VIDEO_CARD = {
  id: "video-editor", name: "Video editor", author: "Olexify", repo: "Olexify/leonote-olexify-plugins",
  description: "Cut clips, add captions, music and pictures on a timeline, and export reels and videos.",
  about: [
    "A timeline with tracks for video, pictures, GIFs, music and text.",
    "Formats for reels, posts, squares and wide video.",
    "Captions from what is said, transitions, filters, moving text and backgrounds.",
    "Your Leonote animations can go on it and stay live.",
    "A project is a small file in your vault that points at your media; nothing is uploaded.",
  ],
  preview: PICS + "preview.webp", pictures: [PICS + "1.webp", PICS + "2.webp", PICS + "3.webp"],
};

let mod = null;
let state = "none"; // "none", "old" (from another version of Leonote) or "ready"
export const videoState = () => state;
export const sizeWords = () => `${Math.max(1, Math.round(PIN.size / 1024))} KB`;
/** Whether the app offers making videos: the editor is here, or the vault has a project made with it. */
export const offersVideo = (app) => state === "ready" || [...app.vault.files.keys()].some((p) => VIDEO_PROJECT.test(p));

export async function readVideoState(app) {
  try { state = await app.host.videoAddonState(PIN.sha); } catch { state = "none"; }
  app.bus.emit("video-addon", state);
  return state;
}

/** What the editor takes from the app, by the file it was written against (web/build.mjs points its imports here). */
async function parts() {
  const [util, icons, ui, media, treestyle, emoji] = await Promise.all([import("./util.js"), import("./icons.js"), import("./ui.js"), import("./media.js"), import("./treestyle.js"), import("./emoji.js")]);
  const later = { "paintanim.js": () => import("./paintanim.js"), "tools.js": () => import("./tools.js"), "aiview.js": () => import("./aiview.js") };
  return { "util.js": util, "icons.js": icons, "ui.js": ui, "media.js": media, "treestyle.js": treestyle, "emoji.js": emoji, load: (f) => later[f]() };
}

/** The editor, when it is on this computer; null when it is not. */
export async function loadVideo(app) {
  if (mod) return mod;
  if (state !== "ready" && (await readVideoState(app)) !== "ready") return null;
  const code = await app.host.videoAddonRead(PIN.sha);
  globalThis.__leonoteParts = await parts();
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  try { mod = await import(url); } finally { URL.revokeObjectURL(url); }
  return mod;
}

let getting = null;
/** Fetches it (asked for by a click). True once it is ready. */
export function installVideo(app) {
  if (!getting) getting = (async () => {
    try { await app.host.videoAddonInstall(PIN.sha); }
    catch (e) { app.toast(`The video editor was not installed: ${plainError(e)}`, { kind: "error", ms: 7000 }); return false; }
    const hidden = app.settings.navHidden || [];
    if (hidden.includes("video")) app.setSetting("navHidden", hidden.filter((x) => x !== "video")); // asked for now, so its button is back
    return (await readVideoState(app)) === "ready";
  })().finally(() => { getting = null; });
  return getting;
}
export async function removeVideo(app) {
  await app.host.videoAddonRemove();
  await readVideoState(app); // an editor already open keeps working until Leonote is closed
}

/** The editor for something the user just asked for: offered first when it is not here. Null: they said no. */
export async function videoEditor(app) {
  const have = await loadVideo(app);
  if (have) return have;
  const { confirmDialog } = await import("./ui.js");
  const ok = await confirmDialog(state === "old" ? "Update the video editor?" : "Get the video editor?",
    `${state === "old" ? "The one you have is from another version of Leonote." : "It is a free add-on by Leonote's maker."} ${sizeWords()}, from GitHub. It runs as part of Leonote, not in a plugin's locked box. Plugins › Video editor removes it again.`,
    { danger: false, ok: state === "old" ? "Update" : "Get it" });
  return ok && (await installVideo(app)) ? loadVideo(app) : null;
}

/** In place of a project when the editor is not here. */
export function missingPage(app, then) {
  const old = state === "old";
  const b = h("button", { class: "btn btn-primary", onclick: async () => {
    b.disabled = true; b.textContent = "Getting it…";
    if (await installVideo(app)) return then();
    b.disabled = false; b.textContent = "Try again";
  } }, old ? "Update the video editor" : "Get the video editor");
  return h("div", { class: "fv-loading fv-addon" }, icon("film"),
    h("p", { text: old ? "The video editor you have is from another version of Leonote." : "This is a video project. The video editor is a free add-on." }),
    h("p", { class: "plugin-sub", text: `${sizeWords()}, from GitHub. Your project is safe either way.` }), b);
}
