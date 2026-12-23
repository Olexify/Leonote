// Frontend build. One esbuild pass, ~50 ms, no framework runtime.
//
//   node web/build.mjs            production bundle into dist/
//   node web/build.mjs --serve    rebuild on change + static server with the
//                                 in-browser mock backend (no Tauri needed)
// LEONOTE_DIST: another folder than dist/ (the tests).

import * as esbuild from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { writeNotices } from "./notices.mjs";
import { readFileSync } from "node:fs";
import { wrapDisplay } from "../scripts/i18n-ast.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = process.env.LEONOTE_DIST || path.join(root, "..", "dist");
const serve = process.argv.includes("--serve");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(path.join(root, "index.html"), path.join(dist, "index.html"));
cpSync(path.join(root, "mini.html"), path.join(dist, "mini.html")); // the always-on-top mini player's own window
cpSync(path.join(root, "mini.js"), path.join(dist, "mini.js"));
cpSync(path.join(root, "ytmini.html"), path.join(dist, "ytmini.html"));
cpSync(path.join(root, "breakpop.html"), path.join(dist, "breakpop.html")); // a break on the desktop while Leonote is out of sight
cpSync(path.join(root, "viewer.html"), path.join(dist, "viewer.html")); // the picture and video viewer's own window
cpSync(path.join(root, "viewer.js"), path.join(dist, "viewer.js"));
cpSync(path.join(root, "script.html"), path.join(dist, "script.html")); // the script window: a note to read while recording
cpSync(path.join(root, "script.js"), path.join(dist, "script.js"));
cpSync(path.join(root, "scriptmap.js"), path.join(dist, "scriptmap.js"));
cpSync(path.join(root, "dvframe.js"), path.join(dist, "dvframe.js")); // what a Dataview block's sandboxed frame runs
cpSync(path.join(root, "pluginframe.js"), path.join(dist, "pluginframe.js")); // what a plugin's sandboxed frame runs
cpSync(path.join(root, "sounds"), path.join(dist, "sounds"), { recursive: true });
cpSync(path.join(root, "voice"), path.join(dist, "voice"), { recursive: true }); // the breaks' spoken lines (ElevenLabs, "Leonote Friend"), ~130 KB
cpSync(path.join(root, "pay"), path.join(dist, "pay"), { recursive: true }); // the QR codes of the donation picker
cpSync(path.join(root, "locales"), path.join(dist, "locales"), { recursive: true }); // the interface in other languages (i18n.js)
cpSync(path.join(root, "lang.js"), path.join(dist, "lang.js")); // reads the chosen language's dictionary before the app starts

// pdf.js parses in a worker, which has to be its own file rather than part of
// the bundle. The shipped build is already self-contained ESM, so it is copied
// straight across; `cmaps` and `standard_fonts` are the data it asks for when
// a PDF leans on CJK encodings or the base-14 fonts it does not embed.
const pdfjs = path.join(root, "..", "node_modules", "pdfjs-dist");
cpSync(path.join(pdfjs, "build", "pdf.worker.min.mjs"), path.join(dist, "pdf.worker.mjs"));
cpSync(path.join(pdfjs, "cmaps"), path.join(dist, "cmaps"), { recursive: true });
cpSync(path.join(pdfjs, "standard_fonts"), path.join(dist, "standard_fonts"), { recursive: true });
// scanned pages (JBIG2, JPEG 2000) are decoded by these two: the plain-script versions, because the app's CSP has no WebAssembly
mkdirSync(path.join(dist, "pdfdecoders"), { recursive: true });
for (const f of ["jbig2_nowasm_fallback.js", "openjpeg_nowasm_fallback.js", "LICENSE_JBIG2", "LICENSE_OPENJPEG"]) cpSync(path.join(pdfjs, "wasm", f), path.join(dist, "pdfdecoders", f));

// Every word the app's own code shows goes through __tr / __trf (scripts/i18n-ast.mjs): the translation lang.js read.
// A window without lang.js (the small ones) shows English. The user's own words - note names, task text - are values,
// not words in the code, and are never touched.
const I18N_HEAD = String.raw`const __tr = globalThis.__tr || ((s) => s), __trf = globalThis.__trf || ((p, a) => p.replace(/\{(\d+)\}/g, (m, i) => (a[i] === undefined ? m : String(a[i]))));` + "\n";
const i18nPlugin = { name: "i18n", setup(b) {
  b.onLoad({ filter: /[\\/]web[\\/][^\\/]+\.js$/ }, (args) => {
    if (/[\\/](mock|lang|build)\.js$/.test(args.path)) return undefined;
    const src = readFileSync(args.path, "utf8");
    const out = wrapDisplay(src);
    return { contents: out === src ? src : I18N_HEAD + out, loader: "js" };
  });
} };

// The video editor is an add-on (videoaddon.js): one file of its own, not in dist/. It is built first, as the app is
// built knowing its SHA-256. What it imports from the app it gets at run time, so nothing is in it twice.
const VIDEO = ["videoedit.js", "videolib.js", "videocanvas.js"];
async function buildVideoAddon() {
  const css = (await esbuild.build({ entryPoints: [path.join(root, "styles", "video.css")], bundle: true, minify: true, write: false, target: ["chrome110"] })).outputFiles[0].text;
  // before the app's own styles, where video.css was read when it was part of them
  const style = `const s = document.createElement("style"); s.textContent = ${JSON.stringify(css)}; document.head.prepend(s);`;
  const r = await esbuild.build({
    stdin: { contents: `export * from "./videoedit.js";\n${style}`, resolveDir: root, sourcefile: "video-editor.js" },
    bundle: true, format: "esm", target: ["chrome110"], minify: true, write: false, legalComments: "none",
    define: options.define,
    plugins: [{ name: "video-addon", setup(b) {
      b.onResolve({ filter: /^\.\// }, (a) => (VIDEO.includes(a.path.slice(2)) ? undefined : { path: a.path.slice(2), namespace: "app" }));
      b.onLoad({ filter: /.*/, namespace: "app" }, (a) => ({ contents: `module.exports = globalThis.__leonoteParts[${JSON.stringify(a.path)}];`, loader: "js" }));
      b.onLoad({ filter: /[\\/]video\w+\.js$/ }, (a) => {
        const src = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        return { contents: I18N_HEAD + wrapDisplay(src).replace(/\bimport\("\.\/([\w.]+)"\)/g, 'globalThis.__leonoteParts.load("$1")'), loader: "js" };
      });
    } }],
  });
  const bytes = r.outputFiles[0].contents, sha = createHash("sha256").update(bytes).digest("hex");
  const out = process.env.LEONOTE_DIST ? path.join(dist, "addons") : path.join(root, "..", "release", "addons");
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) if (/^video-editor-[0-9a-f]{12}\.js$/.test(f)) rmSync(path.join(out, f));
  writeFileSync(path.join(out, `video-editor-${sha.slice(0, 12)}.js`), bytes);
  return { sha, size: bytes.length };
}

const options = {
  entryPoints: {
    app: path.join(root, "main.js"),
    style: path.join(root, "styles", "app.css"),
    mock: path.join(root, "mock.js"),
    ytmini: path.join(root, "ytmini.js"), // the online video's own small window
    breakpop: path.join(root, "breakpop.js"), // a break's card on the desktop while Leonote is out of sight
  },
  outdir: dist,
  bundle: true,
  format: "esm",
  // heavy editors (Excel, Word, code languages) load only when first needed
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
  target: ["chrome110"],
  minify: !serve,
  sourcemap: serve ? "inline" : false,
  legalComments: "none",
  loader: { ".woff2": "file", ".woff": "file" },
  assetNames: "fonts/[name]-[hash]",
  logLevel: "info",
  // __YT_FREE__: a YouTube video plays on while Leonote is hidden, as any other video does. Off by default, which keeps
  // to YouTube's player terms. Building your own copy from source, LEONOTE_YT_FREE=1 turns it on - the one switch.
  define: { __YT_FREE__: String(process.env.LEONOTE_YT_FREE === "1") },
  plugins: [i18nPlugin],
};


options.define.__VIDEO_ADDON__ = JSON.stringify(await buildVideoAddon());
if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: dist, port: 5178 });
  console.log(`serving http://localhost:${port}`);
} else {
  const result = await esbuild.build({ ...options, metafile: true });
  // LEONOTE_META=<file>: what went into each output file, for looking at sizes
  if (process.env.LEONOTE_META) (await import("node:fs")).writeFileSync(process.env.LEONOTE_META, JSON.stringify(result.metafile));
  // the open-source notices travel with the app (Settings › About › Open-source licences)
  const n = writeNotices({ metafile: { inputs: result.metafile.inputs }, repo: path.join(root, ".."), dist });
  console.log(`licenses.txt: ${n.js} JavaScript packages, ${n.rust} Rust crates, ${n.texts} licence texts`);
}
