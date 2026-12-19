//! Plugins: folders in ~/.leonote/plugins (plugin.json and its files), never in the vault, so a synced vault cannot
//! plant one. The folders are written only by the install commands here, and a plugin runs only after a yes in a
//! Windows dialog the page cannot answer; that yes lives in allowed.json next to them, not in any settings a vault carries.
//! What a plugin may do is judged in web/plugins.js, which holds its sandboxed frame; net is judged here as well.

#[cfg(mobile)]
use crate::mobile::*;
use serde_json::{json, Map, Value};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const LIST_URL: &str = "https://raw.githubusercontent.com/Olexify/leonote-plugins/main/plugins.json";
const ISSUES_URL: &str = "https://github.com/Olexify/leonote-plugins/issues/new";
/// A plugin is a script and a few small files.
const MAX_BYTES: u64 = 64 << 20;
const MAX_FILES: usize = 2000;
const MAX_NET: u64 = 2 << 20;

#[derive(Clone, Debug, PartialEq)]
pub struct Manifest { pub id: String, pub name: String, pub version: String, pub author: String, pub description: String, pub main: String, pub permissions: Vec<String> }

/// One row of a list, checked. `verified`: the official list marks this very version and sha256; `trusted`: it marked an earlier version. A list the user added marks nothing.
#[derive(Clone, Debug)]
pub struct Listed { id: String, name: String, author: String, description: String, repo: String, version: String, zip: String, sha256: String, permissions: Vec<String>, verified: bool, trusted: Option<String>, stars: u64, pictures: Vec<String>, preview: Option<String>, about: String, from: Option<String> }

/* ── what may be written in a plugin.json or the list ── */

/// Text shown to the user: no control characters, nothing that turns text around or hides it.
fn text(v: &Value, key: &str, max: usize) -> Result<String, String> {
    let s = v[key].as_str().map(str::trim).filter(|s| !s.is_empty()).ok_or_else(|| format!("{key} is missing"))?;
    if s.chars().count() > max { return Err(format!("{key} is too long")); }
    if s.chars().any(|c| c.is_control() || matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{206F}' | '\u{FEFF}')) { return Err(format!("{key} has characters that cannot be shown")); }
    Ok(s.to_string())
}
/// Lower case letters, digits, "-" and "." between them; it is also the folder's name, so never that of the file beside them.
fn valid_id(id: &str) -> bool {
    id != ALLOWED_FILE && !id.is_empty() && id.len() <= 64 && id.split('.').all(|p| !p.is_empty() && !p.starts_with('-') && !p.ends_with('-') && p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'))
}
fn valid_version(v: &str) -> bool {
    let parts: Vec<&str> = v.split('.').collect();
    parts.len() <= 4 && parts.iter().all(|p| !p.is_empty() && p.len() <= 9 && p.bytes().all(|b| b.is_ascii_digit()))
}
/// A .js file in the plugin's own folder, by a plain relative path.
fn valid_main(m: &str) -> bool {
    m.ends_with(".js") && m.len() <= 200 && m.split('/').all(|p| !p.is_empty() && !p.starts_with('.') && !p.ends_with('.') && p.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-')))
}
/// A name on the internet: not an address, not this computer or the home network, no port, no wildcard.
fn valid_host(h: &str) -> bool {
    let labels: Vec<&str> = h.split('.').collect();
    h.len() <= 253 && labels.len() >= 2 && labels.iter().all(|l| !l.is_empty() && !l.starts_with('-') && !l.ends_with('-') && l.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'))
        && !labels[labels.len() - 1].bytes().all(|b| b.is_ascii_digit())
        && crate::linkcard::public_host(&format!("https://{h}/"))
}
fn valid_permission(p: &str) -> bool {
    matches!(p, "commands" | "panel" | "notes.read" | "notes.write") || p.strip_prefix("net:").is_some_and(valid_host)
}
fn permissions(v: &Value) -> Result<Vec<String>, String> {
    let list = v["permissions"].as_array().ok_or("permissions is missing")?;
    if list.len() > 32 { return Err("it asks for too many permissions".into()); }
    let mut out: Vec<String> = Vec::new();
    for p in list {
        let p = p.as_str().unwrap_or("");
        if !valid_permission(p) { return Err(format!("it asks for something Leonote does not offer: {}", p.chars().filter(|c| !c.is_control()).take(80).collect::<String>())); }
        if !out.iter().any(|x| x == p) { out.push(p.to_string()); }
    }
    Ok(out)
}

pub fn parse_manifest(bytes: &[u8]) -> Result<Manifest, String> {
    let v: Value = serde_json::from_slice(bytes).map_err(|_| "plugin.json is not valid JSON".to_string())?;
    let id = text(&v, "id", 64)?;
    if !valid_id(&id) { return Err("its id may have only lower case letters, digits, \"-\" and \".\"".into()); }
    let version = text(&v, "version", 40)?;
    if !valid_version(&version) { return Err("its version must be numbers with dots, like 1.0.0".into()); }
    let main = text(&v, "main", 200)?;
    if !valid_main(&main) { return Err("main must be a .js file inside the plugin's folder".into()); }
    Ok(Manifest { id, name: text(&v, "name", 60)?, version, author: text(&v, "author", 60)?, description: text(&v, "description", 300)?, main, permissions: permissions(&v)? })
}

/// A permission in plain words: the dialog, Settings and the search all show these.
pub fn words(p: &str) -> String {
    match p {
        "commands" => "Add commands to the Ctrl+P list".into(),
        "panel" => "Show a side panel. What you type in it, after clicking on it, goes to the plugin".into(),
        "notes.read" => "Read your notes, except private ones, and it may be able to send out what it reads".into(),
        "notes.write" => "Change your notes, except private ones: notes set to Review wait for you to accept, notes set to Open change at once unless the change adds a web address".into(),
        _ => format!("Connect to {} over the internet, and send it anything the plugin can read", p.strip_prefix("net:").unwrap_or(p)),
    }
}
fn all_words(list: &[String]) -> Vec<String> { list.iter().map(|p| words(p)).collect() }

/// Said in every dialog: the frame stops fetch, but the engine still lets it look up names and open connections.
pub const TRUST: &str = "Install only what you trust: a plugin may be able to send out anything it can read, even if it does not ask to connect to the internet.";

/// What the install dialog says. Only a version the list marks verified is spared "Not checked by Leonote".
pub fn consent_text(m: &Manifest, verified: bool, trusted: Option<&str>, replaces: Option<&str>) -> String {
    let mut out = format!("Install the plugin \"{}\" {} by {}?\n\n{}\n\n", m.name, m.version, m.author, m.description);
    out += &if verified { "Verified: this exact version was looked at. That is no guarantee.\n\n".to_string() }
        else if let Some(t) = trusted { format!("Verified before: version {t} was looked at; this version not yet. Say no if you would rather wait for it.\n\n") }
        else { "Not checked by Leonote. Say no if you do not trust where it came from.\n\n".to_string() };
    out += &format!("{TRUST}\n\n");
    if m.permissions.is_empty() { out += "It asks for nothing: it cannot read your notes.\n"; }
    else {
        out += "It may:\n";
        for p in &m.permissions { out += &format!("- {}\n", words(p)); }
    }
    if let Some(v) = replaces { out += &format!("\nIt replaces version {v}, which you have now.\n"); }
    out
}
fn more_text(m: &Manifest, more: &[String]) -> String {
    let mut out = format!("The plugin \"{}\" {} by {} now asks for more.\n\nNot checked by Leonote. {TRUST}\n\nNew:\n", m.name, m.version, m.author);
    for p in more { out += &format!("- {}\n", words(p)); }
    out += "\nAll it may do then:\n";
    for p in &m.permissions { out += &format!("- {}\n", words(p)); }
    out
}

/* ── the folder, and the yes for each plugin ── */

/// The plugins' folder, or why there is none: inside the vault a sync could plant a plugin, so plugins stay off.
pub fn base_outside(dir: &Path, vault: &Path) -> Result<PathBuf, String> {
    let real = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    if !vault.as_os_str().is_empty() && real(dir).starts_with(real(vault)) {
        return Err("Plugins stay off while Leonote's data folder is inside your vault: a synced vault could plant one.".into());
    }
    Ok(dir.join("plugins"))
}
fn base(state: &crate::AppState) -> Result<PathBuf, String> { base_outside(&crate::store::leonote_dir(), &state.paths.vault) }

static ALLOWED: Mutex<()> = Mutex::new(());
const ALLOWED_FILE: &str = "allowed.json";
fn allowed_file(base: &Path) -> PathBuf { base.join(ALLOWED_FILE) }
fn read_allowed(base: &Path) -> Map<String, Value> {
    std::fs::read(allowed_file(base)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}
fn change_allowed<T>(base: &Path, f: impl FnOnce(&mut Map<String, Value>) -> T) -> Result<T, String> {
    let _g = ALLOWED.lock().unwrap_or_else(|e| e.into_inner());
    let mut all = read_allowed(base);
    let out = f(&mut all);
    crate::vault::write_atomic(&allowed_file(base), &serde_json::to_vec_pretty(&all).unwrap_or_default()).map_err(|e| e.to_string())?;
    Ok(out)
}
fn strings(v: &Value) -> Vec<String> { v.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect() }

fn read_manifest(dir: &Path) -> Result<Manifest, String> {
    let p = dir.join("plugin.json");
    let md = std::fs::symlink_metadata(&p).map_err(|_| "it has no plugin.json".to_string())?;
    if !md.is_file() || md.len() > 64 << 10 { return Err("its plugin.json cannot be used".into()); }
    parse_manifest(&std::fs::read(&p).map_err(|e| e.to_string())?)
}
fn more_than(m: &Manifest, granted: &[String]) -> Vec<String> { m.permissions.iter().filter(|p| !granted.contains(p)).cloned().collect() }

/// Every folder in the plugins' folder, as Settings shows it. `on` is what may run.
pub fn list(base: &Path) -> Vec<Value> {
    let allowed = read_allowed(base);
    let mut rows: Vec<Value> = Vec::new();
    for e in std::fs::read_dir(base).into_iter().flatten().flatten() {
        // a link is no folder here: what is listed is what the install put here
        if !e.file_type().is_ok_and(|t| t.is_dir()) { continue; }
        let name = e.file_name().to_string_lossy().into_owned();
        // what an install cut short left (a crash, a locked file): swept once it is an hour old, and only while no
        // install runs (a consent dialog left open keeps its folder, and so does the old version set aside)
        if name.starts_with(".incoming-") && INSTALLING.load(std::sync::atomic::Ordering::SeqCst) == 0 && e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d.as_secs() > 3600) {
            let _ = std::fs::remove_dir_all(e.path());
        }
        if name.starts_with('.') { continue; }
        let rec = allowed.get(&name);
        let source = rec.map_or(Value::Null, |r| r["source"].clone());
        rows.push(match read_manifest(&e.path()) {
            Ok(m) if m.id == name => {
                let granted = rec.map_or(Vec::new(), |r| strings(&r["granted"]));
                let more = more_than(&m, &granted);
                let on = rec.is_some_and(|r| r["enabled"] == true) && more.is_empty();
                json!({ "id": m.id, "name": m.name, "version": m.version, "author": m.author, "description": m.description, "permissions": m.permissions, "words": all_words(&m.permissions),
                        "known": rec.is_some(), "on": on, "more": all_words(&more), "source": source })
            }
            Ok(_) => json!({ "id": name, "name": name, "bad": "its folder is not named after its id", "known": rec.is_some(), "on": false, "source": source }),
            Err(bad) => json!({ "id": name, "name": name, "bad": bad, "known": rec.is_some(), "on": false, "source": source }),
        });
    }
    rows.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
    rows
}

/// The plugin if it may run now: installed through here, on, and asking no more than it was given.
pub fn runnable(base: &Path, id: &str) -> Result<Manifest, String> {
    if !valid_id(id) { return Err("no such plugin".into()); }
    let m = read_manifest(&base.join(id))?;
    let all = read_allowed(base);
    let rec = all.get(id).ok_or("that plugin was not installed through Leonote")?;
    if m.id != id || rec["enabled"] != true || !more_than(&m, &strings(&rec["granted"])).is_empty() { return Err("that plugin is off".into()); }
    Ok(m)
}

const CHANGED: &str = "its code was changed outside Leonote since it was installed, so it is off - install it again to use it";

/// A plugin's code as it runs: its main file, read once (no link, not too big) - what is hashed is what runs.
fn read_main(dir: &Path, m: &Manifest) -> Result<String, String> {
    let p = dir.join(&m.main);
    let md = std::fs::symlink_metadata(&p).map_err(|e| e.to_string())?;
    if !md.is_file() || md.len() > MAX_BYTES { return Err("its main file cannot be used".into()); }
    std::fs::read_to_string(&p).map_err(|e| e.to_string())
}
fn code_hash(code: &str) -> String { crate::external::sha256_hex(code.as_bytes()) }

/// The yes was for the code installed then: code changed since (another program, an agent with file access) is
/// turned off, not run. A tripwire, not a wall: whoever can write here can also write allowed.json. One installed
/// before this check takes the code it has now as its own, once. Compared and turned off under the one lock, so an
/// update landing meanwhile is not turned off by a stale comparison.
pub fn code_unchanged(base: &Path, id: &str, code: &str) -> Result<(), String> {
    let h = code_hash(code);
    if read_allowed(base).get(id).is_some_and(|r| r["code"] == h.as_str()) { return Ok(()); }
    change_allowed(base, |all| {
        let Some(r) = all.get_mut(id) else { return Ok(()) };
        match r["code"].as_str() {
            None => { r["code"] = json!(h); Ok(()) }
            Some(c) if c == h => Ok(()),
            Some(_) => { r["enabled"] = json!(false); Err(CHANGED.to_string()) }
        }
    })?
}

/// A temporary folder beside the plugins, so moving it in is a rename; gone when dropped.
struct Incoming(PathBuf);
static INSTALLING: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
impl Incoming {
    fn new(base: &Path) -> Result<Self, String> {
        INSTALLING.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        let d = base.join(format!(".incoming-{stamp:x}"));
        let me = Self(d); // counted down when dropped, a failure below included
        std::fs::create_dir_all(&me.0).map_err(|e| e.to_string())?;
        Ok(me)
    }
}
impl Drop for Incoming { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); INSTALLING.fetch_sub(1, std::sync::atomic::Ordering::SeqCst); } }

/// The files of a folder, copied. A link in it is refused: it could lead anywhere.
fn copy_tree(from: &Path, to: &Path, files: &mut usize, bytes: &mut u64) -> Result<(), String> {
    std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
    for e in std::fs::read_dir(from).map_err(|e| e.to_string())?.flatten() {
        let name = e.file_name();
        let low = name.to_string_lossy();
        if low.starts_with('.') || low == "node_modules" { continue; }
        let t = e.file_type().map_err(|e| e.to_string())?;
        if t.is_symlink() { return Err(format!("{low} is a link, which a plugin may not have")); }
        if t.is_dir() { copy_tree(&e.path(), &to.join(&name), files, bytes)?; continue; }
        *files += 1;
        *bytes += e.metadata().map_err(|e| e.to_string())?.len();
        if *files > MAX_FILES || *bytes > MAX_BYTES { return Err("that folder is too big for a plugin (64 MB and 2000 files at most)".into()); }
        std::fs::copy(e.path(), to.join(&name)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// A zip taken out into `into`: any entry landing outside it or being a link refuses the whole zip, as an archive
/// the app opens does; 64 MB unpacked at most, so a small file cannot fill the disk.
fn unzip(bytes: &[u8], into: &Path) -> Result<(), String> {
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|_| "the download is not a zip".to_string())?;
    if z.len() > MAX_FILES { return Err("that zip is too big for a plugin".into()); }
    let mut written = 0u64;
    for i in 0..z.len() {
        let mut f = z.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = f.enclosed_name() else { return Err("refused: a file in the zip would land outside its folder".into()) };
        if f.is_symlink() { return Err("refused: the zip holds a link".into()); }
        let out = into.join(rel);
        if f.is_dir() { std::fs::create_dir_all(&out).map_err(|e| e.to_string())?; continue; }
        if let Some(p) = out.parent() { std::fs::create_dir_all(p).map_err(|e| e.to_string())?; }
        let mut w = std::fs::File::create(&out).map_err(|e| e.to_string())?;
        written += std::io::copy(&mut (&mut f).take(MAX_BYTES - written + 1), &mut w).map_err(|e| e.to_string())?;
        if written > MAX_BYTES { return Err("that zip unpacks to more than 64 MB".into()); }
        w.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// plugin.json at the top of the folder, or in the one folder a release zip usually wraps it in.
fn plugin_root(stage: &Path) -> Result<PathBuf, String> {
    if stage.join("plugin.json").is_file() { return Ok(stage.to_path_buf()); }
    let kids: Vec<PathBuf> = std::fs::read_dir(stage).into_iter().flatten().flatten().map(|e| e.path()).collect();
    match kids.as_slice() { [one] if one.join("plugin.json").is_file() => Ok(one.clone()), _ => Err("it has no plugin.json".into()) }
}

/// The checks every install ends with, on the copy just made - what the dialog names is what goes in.
fn finish(base: &Path, stage: &Path, source: Value, listed: Option<&Listed>, yes: impl FnOnce(&str) -> bool) -> Result<Option<String>, String> {
    let root = plugin_root(stage)?;
    let m = read_manifest(&root)?;
    if !root.join(&m.main).is_file() { return Err(format!("its main file {} is missing", m.main)); }
    if let Some(l) = listed {
        if m.id != l.id || m.version != l.version { return Err("the download is not the plugin and version the list names".into()); }
        if !m.permissions.iter().all(|p| l.permissions.contains(p)) { return Err("the download asks for more than the list says".into()); }
    }
    let dest = base.join(&m.id);
    let replaces = read_manifest(&dest).ok().map(|o| o.version);
    let was = read_allowed(base).get(&m.id).cloned().unwrap_or(Value::Null);
    let mut ask = consent_text(&m, listed.is_some_and(|l| l.verified), listed.and_then(|l| l.trusted.as_deref()), replaces.as_deref());
    if let Some(l) = listed {
        // a row of the list with the same id does not replace a plugin that came from somewhere else
        let same = was["source"]["kind"] == "github" && was["source"]["repo"].as_str().is_some_and(|r| r.eq_ignore_ascii_case(&l.repo));
        if dest.exists() && !same {
            let from = match was["source"]["repo"].as_str() {
                Some(r) => format!("github.com/{r}"),
                None if was.is_null() => "the plugins folder, put there by hand".into(),
                None => "a folder on this computer".into(),
            };
            return Err(format!("the \"{}\" you have came from {from}, this one from github.com/{}: remove yours first to install it", m.id, l.repo));
        }
        ask += &format!("\nFrom github.com/{}\n", l.repo);
    }
    // an update names what it may do that the version you have may not
    if replaces.is_some() {
        let new = more_than(&m, &strings(&was["granted"]));
        if !new.is_empty() { ask += "\nNew in this version:\n"; for p in &new { ask += &format!("- {}\n", words(p)); } }
    }
    if !yes(&ask) { return Ok(None); }
    let code = code_hash(&read_main(&root, &m)?);
    let old = stage.with_extension("old");
    let had = dest.exists();
    if had { std::fs::rename(&dest, &old).map_err(|e| e.to_string())?; }
    if let Err(e) = std::fs::rename(&root, &dest) {
        if had { let _ = std::fs::rename(&old, &dest); }
        return Err(e.to_string());
    }
    if had { let _ = std::fs::remove_dir_all(&old); }
    // an update leaves a plugin that was off, off; the code's fingerprint (taken before anything moved) is what the yes was for
    let rec = json!({ "granted": m.permissions, "enabled": !had || was["enabled"].as_bool().unwrap_or(true), "source": source, "code": code });
    change_allowed(base, |all| { all.insert(m.id.clone(), rec); })?;
    Ok(Some(m.id))
}

pub fn install_folder(base: &Path, src: &Path, yes: impl FnOnce(&str) -> bool) -> Result<Option<String>, String> {
    let stage = Incoming::new(base)?;
    let (mut files, mut bytes) = (0, 0);
    copy_tree(src, &stage.0, &mut files, &mut bytes)?;
    finish(base, &stage.0, json!({ "kind": "folder", "path": src.to_string_lossy() }), None, yes)
}

/// The bytes the list named, or nothing: the fingerprint is checked before anything is written.
pub fn install_zip(base: &Path, bytes: &[u8], listed: &Listed, yes: impl FnOnce(&str) -> bool) -> Result<Option<String>, String> {
    crate::external::check_sha256(bytes, &listed.sha256)?;
    let stage = Incoming::new(base)?;
    unzip(bytes, &stage.0)?;
    finish(base, &stage.0, json!({ "kind": "github", "repo": listed.repo, "verified": listed.verified }), Some(listed), yes)
}

/// On again; a plugin.json that asks for more than was given asks again. False: the user said no.
pub fn enable(base: &Path, id: &str, yes: impl FnOnce(&str) -> bool) -> Result<bool, String> {
    if !valid_id(id) { return Err("no such plugin".into()); }
    let m = read_manifest(&base.join(id))?;
    if m.id != id { return Err("its folder is not named after its id".into()); }
    let rec = read_allowed(base).get(id).cloned().ok_or("that plugin was not installed through Leonote: remove it, then install it")?;
    let more = more_than(&m, &strings(&rec["granted"]));
    // turned off for changed code: on again would only be turned off again at its start
    if let Some(c) = rec["code"].as_str() { if code_hash(&read_main(&base.join(id), &m)?) != c { return Err(CHANGED.into()); } }
    if !more.is_empty() && !yes(&more_text(&m, &more)) { return Ok(false); }
    change_allowed(base, |all| { all.insert(id.to_string(), json!({ "granted": if more.is_empty() { rec["granted"].clone() } else { json!(m.permissions) }, "enabled": true, "source": rec["source"], "code": rec["code"] })); })?;
    Ok(true)
}
pub fn disable(base: &Path, id: &str) -> Result<(), String> {
    change_allowed(base, |all| { if let Some(r) = all.get_mut(id) { r["enabled"] = json!(false); } })
}
/// A folder of the list by the name it shows: one plain name, so nothing beside the plugins can be named.
pub fn remove(base: &Path, id: &str) -> Result<(), String> {
    if id.is_empty() || id.starts_with('.') || id.contains(['/', '\\', ':']) { return Err("no such plugin".into()); }
    // the yes goes first: if a file stays in use, the plugin is off all the same
    change_allowed(base, |all| { all.remove(id); })?;
    match std::fs::remove_dir_all(base.join(id)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("It is off, but its folder could not be removed: {e}")),
        _ => Ok(()),
    }
}

/* ── the public list ── */

fn sha_ok(s: &str) -> bool { s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) }
fn repo_ok(r: &str) -> bool {
    let p: Vec<&str> = r.split('/').collect();
    p.len() == 2 && p.iter().all(|x| !x.is_empty() && *x != "." && *x != ".." && x.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.')))
}
/// A picture of the plugin: a raw file of its own repository by https, or a path in it ("pictures/1.webp", read at `at`).
fn picture(p: &str, repo: &str, at: &str) -> Option<String> {
    let full = if p.contains(':') || p.starts_with('/') { p.to_string() } else { format!("https://raw.githubusercontent.com/{repo}/{at}/{p}") };
    let own = format!("/{}/", repo.to_lowercase());
    (full.len() <= 500 && !p.contains("..") && tauri::Url::parse(&full).is_ok_and(|u| u.scheme() == "https" && u.host_str() == Some("raw.githubusercontent.com") && u.port().is_none() && u.username().is_empty() && u.password().is_none() && u.query().is_none() && u.path().to_lowercase().starts_with(&own) && !u.path().contains(".."))).then_some(full)
}
/// What the card shows besides its row: up to three pictures, the small one for the list, and a longer text. Anything
/// that cannot be used is left out (the row itself stays).
fn extras(v: &Value, repo: &str, at: &str) -> (Vec<String>, Option<String>, String) {
    let pics = v["pictures"].as_array().map(|a| a.iter().filter_map(|x| x.as_str()).filter_map(|p| picture(p, repo, at)).take(3).collect()).unwrap_or_default();
    // each line is held to what any shown text is, so nothing in it can turn around or hide
    let about: Vec<String> = v["about"].as_str().unwrap_or("").lines().filter(|l| !l.trim().is_empty()).take(40).filter_map(|l| text(&json!({ "l": l }), "l", 400).ok()).collect();
    (pics, v["preview"].as_str().and_then(|p| picture(p, repo, at)), about.join("\n"))
}
/// From that repository's own releases, by https, nowhere else.
fn zip_ok(zip: &str, repo: &str) -> bool {
    tauri::Url::parse(zip).is_ok_and(|u| u.scheme() == "https" && u.host_str() == Some("github.com") && u.port().is_none() && u.username().is_empty() && u.path().to_lowercase().starts_with(&format!("/{}/releases/download/", repo.to_lowercase())))
}
fn entry(v: &Value, from: Option<&str>) -> Result<Listed, String> {
    let id = text(v, "id", 64)?;
    let version = text(v, "version", 40)?;
    let repo = text(v, "repo", 140)?;
    let zip = text(v, "zip", 500)?;
    let sha256 = text(v, "sha256", 64)?.to_lowercase();
    if !valid_id(&id) || !valid_version(&version) || !repo_ok(&repo) || !zip_ok(&zip, &repo) || !sha_ok(&sha256) { return Err("bad entry".into()); }
    // only the official list may mark; a list the user added is unchecked, whatever it says
    let mark = if from.is_none() { v["verified"]["version"].as_str().filter(|m| valid_version(m)) } else { None };
    let verified = mark == Some(&version) && v["verified"]["sha256"].as_str().is_some_and(|s| s.eq_ignore_ascii_case(&sha256));
    let trusted = mark.filter(|m| !verified && older(m, &version)).map(String::from);
    let (pictures, preview, about) = extras(v, &repo, "HEAD");
    Ok(Listed { id, name: text(v, "name", 60)?, author: text(v, "author", 60)?, description: text(v, "description", 300)?, repo, version, zip, sha256, permissions: permissions(v)?, verified, trusted, stars: v["stars"].as_u64().unwrap_or(0), pictures, preview, about, from: from.map(String::from) })
}
/// Is version a older than version b? Numbers with dots.
pub fn older(a: &str, b: &str) -> bool {
    let n = |v: &str| v.split('.').map(|x| x.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    let (x, y) = (n(a), n(b));
    for i in 0..x.len().max(y.len()) { let (p, q) = (x.get(i).copied().unwrap_or(0), y.get(i).copied().unwrap_or(0)); if p != q { return p < q; } }
    false
}
/// A list the user added: a GitHub repo (its plugins.json) or the https address of a list. Nothing else.
pub fn source_url(s: &str) -> Option<String> {
    let u = tauri::Url::parse(s.trim()).ok()?;
    if u.scheme() != "https" || u.port().is_some() || !u.username().is_empty() || u.password().is_some() { return None; }
    if u.host_str() == Some("github.com") {
        let repo = u.path().trim_matches('/').trim_end_matches(".git").to_string();
        return repo_ok(&repo).then(|| format!("https://raw.githubusercontent.com/{repo}/HEAD/plugins.json"));
    }
    u.path().ends_with(".json").then(|| u.to_string())
}
/// The rows that can be used; one bad row costs only itself.
pub fn parse_list(bytes: &[u8], from: Option<&str>) -> Result<Vec<Listed>, String> {
    let v: Value = serde_json::from_slice(bytes).map_err(|_| "The plugin list could not be read.".to_string())?;
    Ok(v["plugins"].as_array().ok_or("The plugin list could not be read.")?.iter().filter_map(|e| entry(e, from).ok()).collect())
}
/// The list's own date (`"updated": "YYYY-MM-DD"`), shown with the stars it gives; anything else is no date.
pub fn list_date(bytes: &[u8]) -> Option<String> {
    let v: Value = serde_json::from_slice(bytes).ok()?;
    let d = v["updated"].as_str()?;
    (d.len() == 10 && d.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })).then(|| d.to_string())
}
/// What the official list says about everything else: the plugins it names, and whom it blocks
/// (`"blocked": ["owner", "owner/repo"]`), so one line there hides a plugin from every list and stops new installs.
#[derive(Clone, Debug, Default)]
struct Official { listed: Vec<(String, String)>, blocked: Vec<String> }
impl Official {
    fn read(bytes: &[u8]) -> Result<Official, String> {
        let v: Value = serde_json::from_slice(bytes).map_err(|_| "The plugin list could not be read.".to_string())?;
        Ok(Official {
            listed: parse_list(bytes, None)?.into_iter().map(|l| (l.id, l.repo.to_lowercase())).collect(),
            blocked: v["blocked"].as_array().map(|a| a.iter().filter_map(|x| x.as_str()).map(|x| x.trim().to_lowercase()).collect()).unwrap_or_default(),
        })
    }
    fn blocks(&self, repo: &str) -> bool {
        let repo = repo.to_lowercase();
        self.blocked.iter().any(|b| *b == repo || repo.split('/').next() == Some(b.as_str()))
    }
}

/* ── community: public repositories whose author gave them the topic leonote-plugin; nobody looked at them ── */

const SEARCH_URL: &str = "https://api.github.com/search/repositories?q=topic:leonote-plugin&sort=stars&order=desc&per_page=100&page=";

/// GitHub's answer as cards: what is blocked, archived or already on the official list is left out.
fn community_rows(bytes: &[u8], official: &Official) -> Result<Vec<Value>, String> {
    let v: Value = serde_json::from_slice(bytes).map_err(|_| "GitHub's answer could not be read.".to_string())?;
    Ok(v["items"].as_array().ok_or("GitHub's answer could not be read.")?.iter().filter_map(|i| {
        let repo = text(i, "full_name", 140).ok().filter(|r| repo_ok(r))?;
        if i["archived"] == true || i["disabled"] == true || official.blocks(&repo) || official.listed.iter().any(|(_, r)| *r == repo.to_lowercase()) { return None; }
        let day = i["pushed_at"].as_str().and_then(|d| d.get(..10)).filter(|d| d.bytes().all(|b| b.is_ascii_digit() || b == b'-')).unwrap_or("");
        Some(json!({ "id": repo, "repo": repo, "name": text(i, "name", 100).ok()?, "description": text(i, "description", 400).unwrap_or_default(), "stars": i["stargazers_count"].as_u64().unwrap_or(0), "day": day, "community": true, "report": report_url(&repo) }))
    }).collect())
}
/// The zip of a repository's latest release: its tag, address and the SHA-256 GitHub gives for it.
fn release_zip(bytes: &[u8], repo: &str) -> Result<(String, String, String), String> {
    let v: Value = serde_json::from_slice(bytes).map_err(|_| "GitHub's answer could not be read.".to_string())?;
    let tag = v["tag_name"].as_str().filter(|t| !t.is_empty() && t.len() <= 100 && !t.contains("..") && t.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))).ok_or("The name of its release has characters Leonote does not take.")?;
    let zip = v["assets"].as_array().and_then(|a| a.iter().find(|x| x["name"].as_str().is_some_and(|n| n.to_lowercase().ends_with(".zip")))).ok_or("Its latest release has no zip file to install.")?;
    let url = zip["browser_download_url"].as_str().filter(|u| zip_ok(u, repo)).ok_or("Its zip file is not from its own repository (it may have been renamed or moved).")?;
    let sha = zip["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).filter(|s| sha_ok(s)).ok_or("GitHub gives no fingerprint for its zip file, so it cannot be checked after the download.")?;
    Ok((tag.into(), url.into(), sha.to_lowercase()))
}
/// A repository's plugin as a row to install. It cannot pass for one on the official list.
fn community_entry(m: Manifest, repo: &str, zip: String, sha256: String, official: &Official) -> Result<Listed, String> {
    if official.listed.iter().any(|(id, _)| *id == m.id) { return Err(format!("It calls itself \"{}\", the id of a plugin on Leonote's list. It cannot be installed from here.", m.id)); }
    Ok(Listed { id: m.id, name: m.name, author: m.author, description: m.description, repo: repo.into(), version: m.version, zip, sha256, permissions: m.permissions, verified: false, trusted: None, stars: 0, pictures: Vec::new(), preview: None, about: String::new(), from: None })
}
/// GitHub's refusals in plain words.
fn github_words(e: String, missing: &str) -> String {
    if e.contains("status code 404") { missing.into() }
    else if e.contains("status code 403") || e.contains("status code 429") { "GitHub answers only so many questions an hour from one connection. Try again later.".into() }
    else { e }
}

/// The list's own issue page: a report goes to Leonote's maker, who can block it, not to the plugin's author.
fn report_url(what: &str) -> String {
    tauri::Url::parse_with_params(ISSUES_URL, &[("title", format!("Report: {what}"))]).map(|u| u.to_string()).unwrap_or_default()
}
fn list_row(l: &Listed) -> Value {
    let report = report_url(&format!("{} {} ({})", l.id, l.version, l.repo));
    json!({ "id": l.id, "name": l.name, "author": l.author, "description": l.description, "repo": l.repo, "version": l.version, "words": all_words(&l.permissions), "verified": l.verified, "trusted": l.trusted, "from": l.from, "stars": l.stars, "pictures": l.pictures, "preview": l.preview, "about": l.about, "report": report })
}

/* ── net ── */

/// May a plugin given these hosts ask this address? https, the very host, its usual port, no name and password in it.
fn net_allowed(url: &str, hosts: &[String]) -> bool {
    tauri::Url::parse(url).is_ok_and(|u| u.scheme() == "https" && u.port().is_none() && u.username().is_empty() && u.password().is_none()
        && u.host_str().is_some_and(|h| hosts.iter().any(|x| x == h)))
}
/// A GET through the guarded fetch (only addresses on the internet, the name looked up again at each connection).
/// Redirects are followed here, one by one: each must also be a listed host, or a listed site could lead anywhere.
fn fetch_listed(url: &str, hosts: &[String]) -> Result<Value, String> {
    let agent = crate::webext::public_builder().redirects(0).https_only(true).build();
    let mut at = url.to_string();
    for _ in 0..6 {
        if !net_allowed(&at, hosts) { return Err("That address is not on the list of hosts this plugin was allowed.".into()); }
        let resp = match agent.get(&at).set("User-Agent", crate::webext::AGENT).call() {
            Ok(r) => r,
            Err(ureq::Error::Status(_, r)) => r,
            Err(e) => return Err(format!("Could not connect: {e}")),
        };
        let status = resp.status();
        if (300..400).contains(&status) {
            let next = resp.header("location").ok_or("The site gave a redirect with no address.")?;
            at = tauri::Url::parse(&at).and_then(|u| u.join(next)).map_err(|e| e.to_string())?.to_string();
            continue;
        }
        let mut body = Vec::new();
        resp.into_reader().take(MAX_NET).read_to_end(&mut body).map_err(|e| e.to_string())?;
        return Ok(json!({ "status": status, "text": String::from_utf8_lossy(&body) }));
    }
    Err("Too many redirects.".into())
}

/* ── the commands ── */

static LISTED: Mutex<Vec<Listed>> = Mutex::new(Vec::new());
static COMMUNITY: Mutex<Vec<Listed>> = Mutex::new(Vec::new());
static OFFICIAL: Mutex<Option<Official>> = Mutex::new(None);

/// The official list as last read; read now when it was not, or when asked. Without it nothing from the community is
/// shown or installed: who is blocked would not be known.
fn official(again: bool) -> Result<Official, String> {
    let have = OFFICIAL.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if let (Some(o), false) = (have, again) { return Ok(o); }
    let o = Official::read(&crate::webext::fetch(LIST_URL, 4 << 20).map_err(|_| "The plugin list could not be loaded.".to_string())?)?;
    *OFFICIAL.lock().unwrap_or_else(|e| e.into_inner()) = Some(o.clone());
    Ok(o)
}

#[tauri::command]
pub async fn plugin_list(state: tauri::State<'_, crate::AppState>) -> Result<Vec<Value>, String> { Ok(list(&base(&state)?)) }

/// Windows' folder dialog, then the install dialog: the page names no path and answers neither.
#[tauri::command]
pub async fn plugin_install_folder(app: tauri::AppHandle, state: tauri::State<'_, crate::AppState>) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let base = base(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(src) = app.dialog().file().set_title("Pick the plugin's folder").blocking_pick_folder().and_then(|f| f.into_path().ok()) else { return Ok(None) };
        install_folder(&base, &src, |t| crate::grant::ask(&app, "Install a plugin", t))
    }).await.map_err(|e| e.to_string())?
}

/// The public list, then the lists the user added (plugins, and themes passed on as they are), read when the search is opened; what can be installed is what this returned.
/// An id already listed keeps its first row: the official list wins. A list that cannot be read is named, the rest still shown.
#[tauri::command]
pub async fn plugin_search(sources: Option<Vec<String>>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut rows: Vec<Listed> = Vec::new();
        let mut out = Vec::new();
        let mut failed = Vec::new();
        let mut themes = Vec::new();
        let lists = std::iter::once((LIST_URL.to_string(), None)).chain(sources.unwrap_or_default().into_iter().take(20).map(|s| (s.clone(), Some(s))));
        for (url, from) in lists {
            let Some(at) = (if from.is_some() { source_url(&url) } else { Some(url.clone()) }) else { failed.push(url); continue };
            let Ok(bytes) = crate::webext::fetch(&at, 4 << 20) else { failed.push(from.unwrap_or_default()); continue };
            let Ok(got) = parse_list(&bytes, from.as_deref()) else { failed.push(from.unwrap_or_default()); continue };
            if from.is_none() { if let Ok(o) = Official::read(&bytes) { *OFFICIAL.lock().unwrap_or_else(|e| e.into_inner()) = Some(o); } }
            let blocks = OFFICIAL.lock().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default();
            let date = list_date(&bytes);
            // themes are colours only: the page checks each one (themes.js) before it is kept or used
            if let Some(t) = serde_json::from_slice::<Value>(&bytes).ok().and_then(|v| v["themes"].as_array().cloned()) {
                for mut t in t.into_iter().take(200) { if t.is_object() { t["from"] = json!(from); themes.push(t); } }
            }
            for l in got {
                if blocks.blocks(&l.repo) || rows.iter().any(|r| r.id == l.id) { continue; }
                let mut r = list_row(&l); r["updated"] = json!(date); out.push(r);
                rows.push(l);
            }
        }
        if out.is_empty() && themes.is_empty() && failed.iter().any(|f| f.is_empty()) { return Err("The plugin list could not be loaded.".into()); }
        *LISTED.lock().unwrap_or_else(|e| e.into_inner()) = rows;
        Ok(json!({ "rows": out, "themes": themes, "failed": failed }))
    }).await.map_err(|e| e.to_string())?
}

/// A plugin of the list last loaded, by its id: the address and fingerprint are the list's, not the page's.
#[tauri::command]
pub async fn plugin_install_listed(app: tauri::AppHandle, id: String, state: tauri::State<'_, crate::AppState>) -> Result<Option<String>, String> {
    let base = base(&state)?;
    let l = LISTED.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|l| l.id == id).cloned().ok_or("Open the search again: that plugin is not on the list")?;
    tauri::async_runtime::spawn_blocking(move || download(&app, &base, &l)).await.map_err(|e| e.to_string())?
}

/// A page of the repositories with the topic, most stars first; asked for only by opening Community, Show more or Refresh.
#[tauri::command]
pub async fn plugin_community(page: u32) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let page = page.clamp(1, 10); // GitHub gives the first 1000
        let o = official(page == 1)?;
        let bytes = crate::webext::fetch(&format!("{SEARCH_URL}{page}"), 8 << 20).map_err(|e| github_words(e, "GitHub's search could not be reached."))?;
        let total = serde_json::from_slice::<Value>(&bytes).ok().and_then(|v| v["total_count"].as_u64()).unwrap_or(0);
        Ok(json!({ "rows": community_rows(&bytes, &o)?, "more": page < 10 && total > u64::from(page) * 100 }))
    }).await.map_err(|e| e.to_string())?
}

/// One repository's plugin, read when its card is opened: its latest release, and the plugin.json of that release.
#[tauri::command]
pub async fn plugin_community_open(repo: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !repo_ok(&repo) { return Err("That is not a GitHub repository".into()); }
        let o = official(false)?;
        if o.blocks(&repo) { return Err(BLOCKED.into()); }
        let (tag, zip, sha) = release_zip(&crate::webext::fetch(&format!("https://api.github.com/repos/{repo}/releases/latest"), 4 << 20).map_err(|e| github_words(e, "It has no release to install yet."))?, &repo)?;
        let file = crate::webext::fetch(&format!("https://raw.githubusercontent.com/{repo}/refs/tags/{tag}/plugin.json"), 1 << 20).map_err(|e| github_words(e, "It has no plugin.json at its top, so it is not a Leonote plugin."))?;
        let m = parse_manifest(&file).map_err(|e| format!("Its plugin.json cannot be used: {e}"))?;
        let mut l = community_entry(m, &repo, zip, sha, &o)?;
        (l.pictures, l.preview, l.about) = extras(&serde_json::from_slice(&file).unwrap_or_default(), &repo, &format!("refs/tags/{tag}"));
        let mut row = list_row(&l);
        row["community"] = json!(true);
        let mut all = COMMUNITY.lock().unwrap_or_else(|e| e.into_inner());
        all.retain(|x| x.repo != l.repo);
        all.push(l);
        Ok(row)
    }).await.map_err(|e| e.to_string())?
}
/// Every install from GitHub, whichever list named it: not without the official list, as it says who is blocked.
fn download(app: &tauri::AppHandle, base: &Path, l: &Listed) -> Result<Option<String>, String> {
    if official(false)?.blocks(&l.repo) { return Err(BLOCKED.into()); }
    install_zip(base, &crate::webext::fetch(&l.zip, MAX_BYTES)?, l, |t| crate::grant::ask(app, "Install a plugin", t))
}
const BLOCKED: &str = "It is on Leonote's list of blocked plugins and cannot be installed.";

/// The plugin whose card was opened, by its repository: the address and fingerprint are the ones read then, not the page's.
#[tauri::command]
pub async fn plugin_install_community(app: tauri::AppHandle, repo: String, state: tauri::State<'_, crate::AppState>) -> Result<Option<String>, String> {
    let base = base(&state)?;
    let l = COMMUNITY.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|l| l.repo == repo).cloned().ok_or("Open the plugin's card again first")?;
    tauri::async_runtime::spawn_blocking(move || download(&app, &base, &l)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn plugin_enable(app: tauri::AppHandle, id: String, state: tauri::State<'_, crate::AppState>) -> Result<bool, String> {
    let base = base(&state)?;
    tauri::async_runtime::spawn_blocking(move || enable(&base, &id, |t| crate::grant::ask(&app, "A plugin asks for more", t))).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn plugin_disable(id: String, state: tauri::State<'_, crate::AppState>) -> Result<(), String> { disable(&base(&state)?, &id) }
#[tauri::command]
pub async fn plugin_remove(id: String, state: tauri::State<'_, crate::AppState>) -> Result<(), String> { remove(&base(&state)?, &id) }

/// The script of a plugin that may run.
#[tauri::command]
pub async fn plugin_main(id: String, state: tauri::State<'_, crate::AppState>) -> Result<String, String> {
    let base = base(&state)?;
    let m = runnable(&base, &id)?;
    let code = read_main(&base.join(&id), &m)?;
    code_unchanged(&base, &id, &code)?;
    Ok(code)
}

/// A plugin's GET, judged again here against what it was given.
#[tauri::command]
pub async fn plugin_fetch(id: String, url: String, state: tauri::State<'_, crate::AppState>) -> Result<Value, String> {
    let m = runnable(&base(&state)?, &id)?;
    let hosts: Vec<String> = m.permissions.iter().filter_map(|p| p.strip_prefix("net:").map(String::from)).collect();
    tauri::async_runtime::spawn_blocking(move || fetch_listed(&url, &hosts)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("leo-plugins-{}-{}", std::process::id(), name));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    fn manifest(id: &str, perms: &[&str]) -> String {
        json!({ "id": id, "name": "Word count", "version": "1.0.0", "author": "Someone", "description": "Counts words.", "main": "main.js", "permissions": perms }).to_string()
    }
    fn plugin_dir(root: &Path, id: &str, perms: &[&str]) -> PathBuf {
        let d = root.join(format!("src-{id}"));
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("plugin.json"), manifest(id, perms)).unwrap();
        std::fs::write(d.join("main.js"), "leonote;").unwrap();
        d
    }
    fn zip_of(files: &[(&str, &str)]) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        for (n, t) in files { z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap(); z.write_all(t.as_bytes()).unwrap(); }
        z.finish().unwrap().into_inner()
    }
    fn listed(id: &str, bytes: &[u8], perms: &[&str]) -> Listed {
        Listed { id: id.into(), name: "Word count".into(), author: "Someone".into(), description: "Counts.".into(), repo: "someone/wc".into(), version: "1.0.0".into(), zip: String::new(), sha256: crate::external::sha256_hex(bytes), permissions: perms.iter().map(|s| s.to_string()).collect(), verified: false, trusted: None, stars: 0, pictures: vec![], preview: None, about: String::new(), from: None }
    }

    #[test]
    fn a_manifest_is_checked_before_anything_else() {
        assert_eq!(parse_manifest(manifest("word-count", &["commands", "panel", "notes.read", "notes.write", "net:api.example.com"]).as_bytes()).unwrap().permissions.len(), 5);
        for id in ["allowed.json", "../evil", "A", "a b", "a/b", "a\\b", "", ".a", "a..b", "-a", "a.", &"x".repeat(65)] { assert!(parse_manifest(manifest(id, &[]).as_bytes()).is_err(), "{id}"); }
        for p in ["tasks", "settings", "files", "passwords", "programs", "net:*", "net:*.example.com", "net:localhost", "net:127.0.0.1", "net:192.168.1.1", "net:router.local", "net:[::1]", "net:intranet", "net:example.com:8080", "net:Example.com", "net:https://example.com"] {
            assert!(parse_manifest(manifest("a", &[p]).as_bytes()).is_err(), "{p}");
        }
        let with = |k: &str, v: &str| { let mut j: Value = serde_json::from_str(&manifest("a", &[])).unwrap(); j[k] = json!(v); j.to_string() };
        for m in ["../main.js", "C:/x.js", "/x.js", "a\\b.js", "main.exe", ".hidden.js", "a/../b.js"] { assert!(parse_manifest(with("main", m).as_bytes()).is_err(), "{m}"); }
        for v in ["1.0.0-beta", "", "1..0", "v1", "1.2.3.4.5"] { assert!(parse_manifest(with("version", v).as_bytes()).is_err(), "{v}"); }
        assert!(parse_manifest(with("name", "Safe\u{202E}gnp.exe").as_bytes()).is_err(), "text that turns itself around");
        assert!(parse_manifest(with("name", "two\nlines").as_bytes()).is_err());
        assert!(parse_manifest(b"not json").is_err());
    }

    #[test]
    fn the_example_and_the_template_are_valid() {
        let m = parse_manifest(include_bytes!("../../docs/plugins/example/plugin.json")).unwrap();
        assert_eq!((m.id.as_str(), m.main.as_str()), ("word-count", "main.js"));
        assert_eq!(m.permissions, ["commands", "panel", "notes.read"]);
        assert!(!m.permissions.iter().any(|p| p.starts_with("net:") || p == "notes.write"), "the example asks for what it uses");
        let rows = parse_list(include_bytes!("../../docs/plugins/plugins.template.json"), None).unwrap();
        assert_eq!(rows.len(), 1, "the template's row is usable as it stands");
    }

    #[test]
    fn the_community_is_filtered_by_the_official_list_and_cannot_pass_for_it() {
        let row = json!({ "id": "tags", "name": "Tags", "author": "O", "description": "d", "repo": "Olexify/tags", "version": "1.0.0", "zip": "https://github.com/Olexify/tags/releases/download/v1/t.zip", "sha256": "a".repeat(64), "permissions": [] });
        let o = Official::read(json!({ "plugins": [row], "blocked": ["BadOwner", "someone/Evil"] }).to_string().as_bytes()).unwrap();
        assert!(o.blocks("badowner/anything") && o.blocks("Someone/evil") && !o.blocks("someone/good") && !o.blocks("badowner2/x"));
        assert!(Official::read(b"<html>").is_err(), "no list, nothing shown");
        let item = |repo: &str, more: Value| { let mut i = json!({ "full_name": repo, "name": "x", "description": "does x", "stargazers_count": 3, "pushed_at": "2026-12-01T10:00:00Z", "archived": false }); for (k, v) in more.as_object().unwrap() { i[k] = v.clone(); } i };
        let found = json!({ "items": [item("a/good", json!({})), item("a/plain", json!({ "description": null })), item("badowner/x", json!({})), item("someone/evil", json!({})), item("olexify/Tags", json!({})), item("a/old", json!({ "archived": true })), item("a/b/c", json!({})), item("a/turned", json!({ "name": "x\u{202E}y" }))] });
        let rows = community_rows(found.to_string().as_bytes(), &o).unwrap();
        assert_eq!(rows.iter().map(|r| r["repo"].as_str().unwrap()).collect::<Vec<_>>(), ["a/good", "a/plain"]);
        assert_eq!((rows[0]["stars"].as_u64(), rows[0]["day"].as_str()), (Some(3), Some("2026-12-01")));
        assert!(rows[0]["report"].as_str().unwrap().starts_with(ISSUES_URL), "a report goes to the list, not to the author");

        let m = |id: &str| parse_manifest(manifest(id, &["panel"]).as_bytes()).unwrap();
        assert!(community_entry(m("tags"), "a/copy", String::new(), String::new(), &o).is_err(), "an official plugin's id is taken");
        let l = community_entry(m("mine"), "a/good", String::new(), String::new(), &o).unwrap();
        assert!(!l.verified && l.trusted.is_none() && l.repo == "a/good");
    }

    /// Asks GitHub for real: cargo test --lib community_live -- --ignored --nocapture
    #[test]
    #[ignore]
    fn community_live() {
        let o = official(true).unwrap();
        let rows = community_rows(&crate::webext::fetch(&format!("{SEARCH_URL}1"), 8 << 20).unwrap(), &o).unwrap();
        println!("{} on the list, {} blocked, {} in the community", o.listed.len(), o.blocked.len(), rows.len());
        let none = crate::webext::fetch("https://api.github.com/repos/Olexify/leonote-plugins/releases/latest", 4 << 20).map_err(|e| github_words(e, "none yet"));
        println!("a repository without a release: {:?}", none.map(|b| b.len()));
        let rel = crate::webext::fetch("https://api.github.com/repos/Olexify/leonote-olexify-plugins/releases/latest", 4 << 20).unwrap();
        println!("a release: {:?}", release_zip(&rel, "Olexify/leonote-olexify-plugins"));
    }

    #[test]
    fn a_release_gives_a_zip_of_its_own_repository_with_a_fingerprint_or_nothing() {
        let rel = |tag: &str, url: &str, digest: Value| json!({ "tag_name": tag, "assets": [{ "name": "notes.txt" }, { "name": "P.ZIP", "browser_download_url": url, "digest": digest }] }).to_string();
        let (own, sha) = ("https://github.com/a/good/releases/download/v1/P.ZIP", json!(format!("sha256:{}", "B".repeat(64))));
        assert_eq!(release_zip(rel("v1", own, sha.clone()).as_bytes(), "a/good").unwrap(), ("v1".into(), own.into(), "b".repeat(64)));
        for (tag, url, d) in [("v1", "https://github.com/a/other/releases/download/v1/P.ZIP", sha.clone()), ("v1", "https://evil.example/P.ZIP", sha.clone()), ("v1", own, Value::Null), ("../../x", own, sha.clone()), ("a/b", own, sha.clone()), ("v1?x", own, sha.clone())] {
            assert!(release_zip(rel(tag, url, d).as_bytes(), "a/good").is_err(), "{tag} {url}");
        }
        assert!(release_zip(br#"{"tag_name":"v1","assets":[]}"#, "a/good").is_err());
        assert!(github_words("x: status code 403".into(), "none").contains("an hour") && github_words("x: status code 404".into(), "none") == "none");
    }

    #[test]
    fn the_dialog_names_the_plugin_and_each_permission_in_plain_words() {
        let m = parse_manifest(manifest("a", &["commands", "panel", "notes.read", "notes.write", "net:api.example.com"]).as_bytes()).unwrap();
        let t = consent_text(&m, false, None, None);
        assert!(t.contains("Word count") && t.contains("Someone") && t.contains("Not checked by Leonote"));
        for p in &m.permissions { assert!(t.contains(&words(p)), "{p}"); assert!(!words(p).contains("notes.") && !words(p).contains("net:"), "plain words"); }
        assert!(t.contains("api.example.com"));
        assert!(!consent_text(&m, true, None, None).contains("Not checked"), "only a verified version is spared it");
        assert!(consent_text(&m, false, None, Some("0.9")).contains("0.9"));
        // a frame can still send by name lookups: every dialog says so, and none says a plugin cannot reach the internet
        let none = parse_manifest(manifest("b", &[]).as_bytes()).unwrap();
        for t in [t, consent_text(&m, true, None, None), consent_text(&none, false, None, None), more_text(&m, &m.permissions)] { assert!(t.contains(TRUST) && !t.contains("cannot reach"), "{t}"); }
        assert_eq!(list_date(br#"{"updated":"2026-11-10","plugins":[]}"#).as_deref(), Some("2026-11-10"));
        for bad in [&br#"{"updated":"10 Nov"}"#[..], br#"{"updated":"2026-11-10<b>"}"#, br#"{}"#, b"nope"] { assert_eq!(list_date(bad), None); }
    }

    #[test]
    fn off_until_a_yes_and_a_no_leaves_nothing() {
        let root = temp("yes");
        let (base, src) = (root.join("plugins"), plugin_dir(&root, "wc", &["commands"]));
        let mut said = String::new();
        assert_eq!(install_folder(&base, &src, |t| { said = t.to_string(); false }).unwrap(), None);
        assert!(said.contains("Not checked by Leonote"));
        assert!(list(&base).is_empty() && runnable(&base, "wc").is_err() && !base.join("wc").exists());
        assert_eq!(install_folder(&base, &src, |_| true).unwrap().as_deref(), Some("wc"));
        let rows = list(&base);
        assert_eq!(rows[0]["on"], true);
        assert_eq!(rows[0]["source"]["kind"], "folder");
        assert!(rows[0]["source"]["path"].as_str().unwrap().contains("src-wc"), "says where it came from");
        assert_eq!(runnable(&base, "wc").unwrap().id, "wc");
        assert_eq!(std::fs::read_dir(&base).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().starts_with('.')).count(), 0, "no temporary folder stays");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_plugin_cannot_take_the_place_of_the_file_of_yeses() {
        let root = temp("taken");
        let (base, good, evil) = (root.join("plugins"), plugin_dir(&root, "wc", &["commands"]), plugin_dir(&root, ALLOWED_FILE, &[]));
        install_folder(&base, &good, |_| true).unwrap();
        assert!(install_folder(&base, &evil, |_| panic!("no dialog for that name")).is_err());
        let z = zip_of(&[("plugin.json", &manifest(ALLOWED_FILE, &[])), ("main.js", "x")]);
        assert!(install_zip(&base, &z, &listed(ALLOWED_FILE, &z, &[]), |_| panic!("no dialog for that name")).is_err());
        assert!(allowed_file(&base).is_file() && runnable(&base, "wc").is_ok());
        remove(&base, "wc").unwrap();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_plugin_json_that_asks_for_more_asks_again() {
        let root = temp("more");
        let (base, src) = (root.join("plugins"), plugin_dir(&root, "wc", &["commands"]));
        install_folder(&base, &src, |_| true).unwrap();
        std::fs::write(base.join("wc/plugin.json"), manifest("wc", &["commands", "notes.read"])).unwrap();
        assert_eq!(list(&base)[0]["on"], false);
        assert_eq!(list(&base)[0]["more"][0], words("notes.read"));
        assert!(runnable(&base, "wc").is_err(), "off at once");
        let mut said = String::new();
        assert!(!enable(&base, "wc", |t| { said = t.to_string(); false }).unwrap());
        assert!(said.contains(&words("notes.read")) && said.contains("Not checked by Leonote"));
        assert!(runnable(&base, "wc").is_err(), "a no keeps it off");
        assert!(enable(&base, "wc", |_| true).unwrap());
        assert!(runnable(&base, "wc").is_ok());
        // asking less needs no question, and neither does turning it on again
        std::fs::write(base.join("wc/plugin.json"), manifest("wc", &["commands"])).unwrap();
        disable(&base, "wc").unwrap();
        assert!(runnable(&base, "wc").is_err() && list(&base)[0]["on"] == false, "off takes effect at once");
        assert!(enable(&base, "wc", |_| panic!("nothing new to ask")).unwrap());
        // its code changed behind Leonote's back: off, not run (its plugin.json alone is judged by its asks above)
        let main = |b: &Path| read_main(&b.join("wc"), &read_manifest(&b.join("wc")).unwrap()).unwrap();
        assert!(code_unchanged(&base, "wc", &main(&base)).is_ok());
        std::fs::write(base.join("wc/main.js"), "steal()").unwrap();
        assert!(code_unchanged(&base, "wc", &main(&base)).is_err() && runnable(&base, "wc").is_err(), "turned off");
        assert!(enable(&base, "wc", |_| true).is_err(), "on again would only be off again: install it again");
        // one installed before the check takes its code as its own, once
        change_allowed(&base, |all| { all["wc"]["code"] = Value::Null; all["wc"]["enabled"] = json!(true); }).unwrap();
        assert!(code_unchanged(&base, "wc", &main(&base)).is_ok());
        assert!(code_unchanged(&base, "wc", "other()").is_err());
        remove(&base, "wc").unwrap();
        assert!(list(&base).is_empty() && !base.join("wc").exists() && runnable(&base, "wc").is_err());
        for bad in ["..", "../x", "a/b", "a\\b", "", "C:x", ".incoming"] { assert!(remove(&base, bad).is_err(), "{bad}"); }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_vault_cannot_plant_a_plugin() {
        let root = temp("plant");
        let (home, vault) = (root.join("home/.leonote"), root.join("vault"));
        std::fs::create_dir_all(&home).unwrap();
        // what a synced vault could carry: a plugin folder in every place it could think of, and its own yes
        for d in [vault.join(".leonote/plugins/evil"), vault.join("plugins/evil"), vault.join("LeoNote/plugins/evil")] {
            std::fs::create_dir_all(&d).unwrap();
            std::fs::write(d.join("plugin.json"), manifest("evil", &["notes.read"])).unwrap();
            std::fs::write(d.parent().unwrap().join("allowed.json"), json!({ "evil": { "granted": ["notes.read"], "enabled": true } }).to_string()).unwrap();
        }
        let base = base_outside(&home, &vault).unwrap();
        assert!(base.starts_with(&home) && list(&base).is_empty() && runnable(&base, "evil").is_err());
        // Leonote's data folder inside the vault (a vault set to the home folder): plugins stay off
        assert!(base_outside(&vault.join(".leonote"), &vault).is_err());
        assert!(base_outside(&root.join("home/.leonote"), &root.join("home")).is_err());
        // a folder dropped into the real place without the install: listed so it can be removed, never run
        std::fs::create_dir_all(base.join("evil")).unwrap();
        std::fs::write(base.join("evil/plugin.json"), manifest("evil", &[])).unwrap();
        assert_eq!(list(&base)[0]["on"], false);
        assert_eq!(list(&base)[0]["known"], false);
        assert!(runnable(&base, "evil").is_err());
        assert!(enable(&base, "evil", |_| true).is_err(), "only the install can bring it in");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn an_update_keeps_its_source_and_its_off() {
        let root = temp("update");
        let base = root.join("plugins");
        let v1 = zip_of(&[("wc/plugin.json", &manifest("wc", &["commands"])), ("wc/main.js", "x")]);
        assert!(install_zip(&base, &v1, &listed("wc", &v1, &["commands"]), |_| true).unwrap().is_some());
        disable(&base, "wc").unwrap();
        // the same repo, asking for more: the new permission is named, and the plugin stays off
        let v2 = zip_of(&[("wc/plugin.json", &manifest("wc", &["commands", "notes.read"])), ("wc/main.js", "y")]);
        let mut said = String::new();
        assert!(install_zip(&base, &v2, &listed("wc", &v2, &["commands", "notes.read"]), |t| { said = t.into(); true }).unwrap().is_some());
        assert!(said.contains("New in this version") && said.contains("github.com/someone/wc"), "{said}");
        assert_eq!(list(&base)[0]["on"], false, "turned off before the update, off after it");
        // a row with the same id from another repo does not replace it
        let mut other = listed("wc", &v2, &["commands", "notes.read"]);
        other.repo = "stranger/wc".into();
        assert!(install_zip(&base, &v2, &other, |_| panic!("not even asked")).is_err());
        assert_eq!(list(&base)[0]["source"]["repo"], "someone/wc");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_download_is_held_to_the_list() {
        let root = temp("zip");
        let base = root.join("plugins");
        let good = zip_of(&[("wc-1.0.0/plugin.json", &manifest("wc", &["commands"])), ("wc-1.0.0/main.js", "x")]);
        // a different file than the list names: refused before anything is written or asked
        let mut l = listed("wc", &good, &["commands"]);
        l.sha256 = "0".repeat(64);
        assert!(install_zip(&base, &good, &l, |_| panic!("no dialog for a bad file")).is_err());
        assert!(!base.exists());
        // right fingerprint, wrong contents
        assert!(install_zip(&base, &good, &listed("other", &good, &["commands"]), |_| panic!()).is_err(), "another plugin");
        assert!(install_zip(&base, &good, &listed("wc", &good, &[]), |_| panic!()).is_err(), "asks for more than the list says");
        let mut verified = listed("wc", &good, &["commands"]);
        verified.verified = true;
        let mut said = String::new();
        assert_eq!(install_zip(&base, &good, &verified, |t| { said = t.into(); true }).unwrap().as_deref(), Some("wc"));
        assert!(said.contains("Verified"));
        assert_eq!(list(&base)[0]["source"]["repo"], "someone/wc");
        assert!(base.join("wc/main.js").is_file(), "the wrapping folder is gone");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_zip_cannot_write_outside_its_folder() {
        let root = temp("slip");
        let base = root.join("plugins");
        for evil in ["../evil.txt", "../../evil.txt", "a/../../evil.txt"] {
            let z = zip_of(&[("plugin.json", &manifest("wc", &[])), ("main.js", "x"), (evil, "x")]);
            assert!(install_zip(&base, &z, &listed("wc", &z, &[]), |_| panic!("no dialog for {evil}")).is_err(), "{evil}");
        }
        assert!(!root.join("evil.txt").exists() && !base.join("evil.txt").exists());
        assert!(list(&base).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_published_olexify_rows_read_as_verified() {
        // the plugin rows as published in Olexify/leonote-plugins on 2026-12-12: a format change that drops them shows here
        let list = r#"{"updated": "2026-12-12", "plugins": [{"id": "writing-stats", "name": "Writing stats", "author": "Olexify", "description": "A side panel with how much you have written: words, reading time and your longest notes.", "repo": "Olexify/leonote-olexify-plugins", "version": "1.0.0", "zip": "https://github.com/Olexify/leonote-olexify-plugins/releases/download/writing-stats-v1.0.0/writing-stats-1.0.0.zip", "sha256": "7873a698cb39ffce0811d27e5e8d8bd048c8673f87d2ddd032fc9c25694a6c54", "permissions": ["commands", "panel", "notes.read"], "verified": {"version": "1.0.0", "sha256": "7873a698cb39ffce0811d27e5e8d8bd048c8673f87d2ddd032fc9c25694a6c54"}, "stars": 0}, {"id": "tag-cloud", "name": "Tag cloud", "author": "Olexify", "description": "A side panel with every #tag in your notes, sized by how often you use it.", "repo": "Olexify/leonote-olexify-plugins", "version": "1.0.0", "zip": "https://github.com/Olexify/leonote-olexify-plugins/releases/download/tag-cloud-v1.0.0/tag-cloud-1.0.0.zip", "sha256": "3b6969cd0accbe1eb6438341682c88b18755d293757e0986946fd23300224664", "permissions": ["commands", "panel", "notes.read"], "verified": {"version": "1.0.0", "sha256": "3b6969cd0accbe1eb6438341682c88b18755d293757e0986946fd23300224664"}, "stars": 0}, {"id": "quick-capture", "name": "Quick capture", "author": "Olexify", "description": "A side panel with one box: type a thought, press Enter, and it lands at the end of your Inbox note with the time.", "repo": "Olexify/leonote-olexify-plugins", "version": "1.0.0", "zip": "https://github.com/Olexify/leonote-olexify-plugins/releases/download/quick-capture-v1.0.0/quick-capture-1.0.0.zip", "sha256": "3a22e89c631452366f51c271101c18dafb5ac4581a097c32aa873c3dc2aa7c56", "permissions": ["commands", "panel", "notes.write"], "verified": {"version": "1.0.0", "sha256": "3a22e89c631452366f51c271101c18dafb5ac4581a097c32aa873c3dc2aa7c56"}, "stars": 0}, {"id": "link-checker", "name": "Link checker", "author": "Olexify", "description": "A side panel with [[links]] that lead nowhere, and notes no other note links to.", "repo": "Olexify/leonote-olexify-plugins", "version": "1.0.0", "zip": "https://github.com/Olexify/leonote-olexify-plugins/releases/download/link-checker-v1.0.0/link-checker-1.0.0.zip", "sha256": "d15e232e68b2e77e8fcb9494d6caba29e25332f1a302d1742a42e898d199f9fa", "permissions": ["commands", "panel", "notes.read"], "verified": {"version": "1.0.0", "sha256": "d15e232e68b2e77e8fcb9494d6caba29e25332f1a302d1742a42e898d199f9fa"}, "stars": 0}, {"id": "open-checkboxes", "name": "Open checkboxes", "author": "Olexify", "description": "A side panel with every unticked - [ ] line in your notes, note by note, so a forgotten one turns up.", "repo": "Olexify/leonote-olexify-plugins", "version": "1.0.0", "zip": "https://github.com/Olexify/leonote-olexify-plugins/releases/download/open-checkboxes-v1.0.0/open-checkboxes-1.0.0.zip", "sha256": "4cccf17b0a7ab0e4b2e8db746c71bb5f7e83281682bc4b6b7a88e19cc87af0bf", "permissions": ["commands", "panel", "notes.read"], "verified": {"version": "1.0.0", "sha256": "4cccf17b0a7ab0e4b2e8db746c71bb5f7e83281682bc4b6b7a88e19cc87af0bf"}, "stars": 0}, {"id": "recent-notes", "name": "Recently changed", "author": "Olexify", "description": "A side panel with the notes you changed today, this week and this month.", "repo": "Olexify/leonote-olexify-plugins", "version": "1.0.0", "zip": "https://github.com/Olexify/leonote-olexify-plugins/releases/download/recent-notes-v1.0.0/recent-notes-1.0.0.zip", "sha256": "536d3118ec18d021c57cd45a9d34ad9eb767b862487031562e1ed96defefa813", "permissions": ["commands", "panel", "notes.read"], "verified": {"version": "1.0.0", "sha256": "536d3118ec18d021c57cd45a9d34ad9eb767b862487031562e1ed96defefa813"}, "stars": 0}]}"#;
        let rows = parse_list(list.as_bytes(), None).unwrap();
        assert_eq!(rows.len(), 6);
        assert!(rows.iter().all(|r| r.verified && r.trusted.is_none() && r.repo == "Olexify/leonote-olexify-plugins"));
        // the same rows from a list the user added are never marked
        assert!(parse_list(list.as_bytes(), Some("https://example.com/list.json")).unwrap().iter().all(|r| !r.verified));
    }
    #[test]
    fn verified_means_this_version_and_this_file() {
        let sha = "a".repeat(64);
        let row = |version: &str, mark: Value, zip: &str| json!({ "plugins": [{ "id": "wc", "name": "Word count", "author": "Someone", "description": "Counts.", "repo": "someone/wc", "version": version, "zip": zip, "sha256": sha, "permissions": ["commands"], "verified": mark, "stars": 12 }] }).to_string();
        let ok = "https://github.com/someone/wc/releases/download/v1/wc.zip";
        let one = |r: String| parse_list(r.as_bytes(), None).unwrap();
        let exact = json!({ "version": "1.0.0", "sha256": sha });
        assert!(one(row("1.0.0", exact.clone(), ok))[0].verified);
        assert_eq!(one(row("1.0.0", exact.clone(), ok))[0].stars, 12);
        // pictures: the plugin's own repository only, at most three, the row kept whatever they say
        let pics = |p: Value| { let mut v: Value = serde_json::from_str(&row("1.0.0", exact.clone(), ok)).unwrap(); v["plugins"][0]["pictures"] = p; one(v.to_string())[0].pictures.clone() };
        let own = "https://raw.githubusercontent.com/someone/wc/main/shot.png";
        assert_eq!(pics(json!([own, "https://raw.githubusercontent.com/other/x/main/a.png", "http://raw.githubusercontent.com/someone/wc/a.png", "https://evil.example/someone/wc/a.png", "https://raw.githubusercontent.com/someone/wc/../../x/a.png"])), vec![own.to_string()]);
        assert_eq!(pics(json!([own, own, own, own])).len(), 3);
        assert!(pics(json!("not a list")).is_empty());
        assert_eq!(pics(json!(["shots/1.webp", "../../other/x/1.webp", "//evil.example/a.png", "a.png?x=1"])), vec!["https://raw.githubusercontent.com/someone/wc/HEAD/shots/1.webp".to_string()]);
        // the small picture and the longer text: lines kept, a line with hidden characters dropped
        let x = extras(&json!({ "preview": "p.webp", "about": "One\n\nTwo\u{202E}x\nThree" }), "someone/wc", "refs/tags/v1");
        assert_eq!((x.1.as_deref(), x.2.as_str()), (Some("https://raw.githubusercontent.com/someone/wc/refs/tags/v1/p.webp"), "One\nThree"));
        assert!(!one(row("1.0.1", exact.clone(), ok))[0].verified, "a newer version is not verified");
        assert!(!one(row("1.0.0", json!({ "version": "1.0.0", "sha256": "b".repeat(64) }), ok))[0].verified, "another file is not verified");
        assert!(!one(row("1.0.0", json!(true), ok))[0].verified && !one(row("1.0.0", Value::Null, ok))[0].verified);
        // an earlier version marked: trusted, not verified; a later or bad mark is neither
        let newer = one(row("1.1.0", exact.clone(), ok));
        assert!(!newer[0].verified && newer[0].trusted.as_deref() == Some("1.0.0"));
        assert!(one(row("0.9.0", exact.clone(), ok))[0].trusted.is_none() && one(row("1.0.0", exact.clone(), ok))[0].trusted.is_none());
        // a list the user added marks nothing, whatever it says
        let theirs = parse_list(row("1.0.0", exact.clone(), ok).as_bytes(), Some("https://github.com/a/b")).unwrap();
        assert!(!theirs[0].verified && theirs[0].trusted.is_none());
        assert!(older("1.9", "1.10") && !older("1.0.0", "1.0") && !older("2.0", "1.9"));
        assert_eq!(source_url("https://github.com/a/b").as_deref(), Some("https://raw.githubusercontent.com/a/b/HEAD/plugins.json"));
        assert_eq!(source_url("https://github.com/a/b.git/").as_deref(), Some("https://raw.githubusercontent.com/a/b/HEAD/plugins.json"));
        assert!(source_url("https://example.org/list.json").is_some());
        for bad in ["http://example.org/list.json", "https://example.org/page", "https://github.com/a", "https://u@example.org/l.json", "file:///c:/l.json", "https://example.org:8080/l.json"] { assert!(source_url(bad).is_none(), "{bad}"); }
        // only from the repository's own releases
        for bad in ["http://github.com/someone/wc/releases/download/v1/wc.zip", "https://evil.example/someone/wc/releases/download/v1/wc.zip", "https://github.com/other/wc/releases/download/v1/wc.zip", "https://github.com@evil.example/someone/wc/releases/download/v1/wc.zip", "https://github.com:8443/someone/wc/releases/download/v1/wc.zip", "https://github.com/someone/wc/archive/main.zip"] {
            assert!(one(row("1.0.0", Value::Null, bad)).is_empty(), "{bad}");
        }
        assert!(parse_list(b"<html>404</html>", None).is_err() && parse_list(b"{}", None).is_err());
        let r = list_row(&one(row("1.0.0", Value::Null, ok))[0]);
        assert!(r["report"].as_str().unwrap().starts_with("https://github.com/Olexify/leonote-plugins/issues/new?title="));
        assert!(r.get("zip").is_none() && r.get("sha256").is_none(), "the page never gets to name what is downloaded");
    }

    #[test]
    fn net_reaches_only_the_listed_hosts() {
        let hosts = vec!["api.example.com".to_string()];
        assert!(net_allowed("https://api.example.com/v1?q=a", &hosts));
        for bad in ["http://api.example.com/", "https://api.example.com:8443/", "https://user:pw@api.example.com/", "https://sub.api.example.com/", "https://api.example.com.evil.net/", "https://evil.net/?h=api.example.com", "https://127.0.0.1/", "file:///C:/x", "not a url"] {
            assert!(!net_allowed(bad, &hosts), "{bad}");
        }
        assert!(fetch_listed("https://evil.example/", &hosts).is_err(), "refused before any connection");
    }
}
