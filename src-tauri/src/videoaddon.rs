//! The video editor's script: not in the package, fetched on a click (web/videoaddon.js). It runs as part of the app,
//! so only the one file this build was made with is ever taken or handed over - by its SHA-256, checked at every read.

use std::path::{Path, PathBuf};

const RELEASES: &str = "https://github.com/Olexify/leonote-olexify-plugins/releases/download";
const MAX: u64 = 4 << 20;

fn sha_ok(s: &str) -> bool { s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) }
fn kept(dir: &Path) -> PathBuf { dir.join("addons").join("video-editor.js") }
fn file_name(sha: &str) -> String { format!("video-editor-{}.js", &sha[..12]) }

/// "ready", "old" (a file this build does not take) or "none".
fn state_in(dir: &Path, sha: &str) -> &'static str {
    match std::fs::read(kept(dir)) {
        Err(_) => "none",
        Ok(b) if sha_ok(sha) && crate::external::check_sha256(&b, sha).is_ok() => "ready",
        Ok(_) => "old",
    }
}
fn read_in(dir: &Path, sha: &str) -> Result<String, String> {
    let b = std::fs::read(kept(dir)).map_err(|_| "The video editor is not installed.".to_string())?;
    if !sha_ok(sha) { return Err("The video editor could not be checked.".into()); }
    crate::external::check_sha256(&b, sha).map_err(|_| "The video editor's file was changed or is from another version. Get it again.".to_string())?;
    String::from_utf8(b).map_err(|e| e.to_string())
}
/// A file beside the program (a build of your own), else the download; either is held against the fingerprint.
fn install_in(dir: &Path, beside: Option<&Path>, sha: &str, fetch: impl FnOnce(&str) -> Result<Vec<u8>, String>) -> Result<(), String> {
    if !sha_ok(sha) { return Err("This build has no video editor of its own.".into()); }
    let sha = sha.to_lowercase();
    let name = file_name(&sha);
    let local = beside.and_then(|d| std::fs::read(d.join(&name)).ok()).filter(|b| crate::external::check_sha256(b, &sha).is_ok());
    let bytes = match local { Some(b) => b, None => fetch(&format!("{RELEASES}/video-editor-{}/{name}", &sha[..12]))? };
    crate::external::check_sha256(&bytes, &sha)?;
    let to = kept(dir);
    std::fs::create_dir_all(to.parent().unwrap_or(dir)).map_err(|e| e.to_string())?;
    crate::vault::write_atomic(&to, &bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn video_addon_state(sha: String) -> String { state_in(&crate::store::leonote_dir(), &sha).into() }
#[tauri::command]
pub async fn video_addon_read(sha: String) -> Result<String, String> { read_in(&crate::store::leonote_dir(), &sha) }
#[tauri::command]
pub async fn video_addon_install(sha: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let exe = std::env::current_exe().ok();
        install_in(&crate::store::leonote_dir(), exe.as_deref().and_then(Path::parent), &sha, |u| crate::webext::fetch(u, MAX))
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn video_addon_remove() -> Result<(), String> {
    match std::fs::remove_file(kept(&crate::store::leonote_dir())) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_builds_own_file_is_taken_and_read() {
        let d = std::env::temp_dir().join(format!("leo-videoaddon-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let good = b"export const x = 1;".to_vec();
        let sha = crate::external::sha256_hex(&good);
        assert_eq!(state_in(&d, &sha), "none");
        assert!(install_in(&d, None, &sha, |_| Ok(b"evil".to_vec())).is_err());
        assert_eq!(state_in(&d, &sha), "none", "a wrong download leaves nothing");
        assert!(install_in(&d, None, "../x", |_| Ok(good.clone())).is_err());
        install_in(&d, None, &sha, |u| { assert_eq!(u, format!("{RELEASES}/video-editor-{0}/video-editor-{0}.js", &sha[..12])); Ok(good.clone()) }).unwrap();
        assert_eq!((state_in(&d, &sha), read_in(&d, &sha).unwrap().as_str()), ("ready", "export const x = 1;"));
        // a changed file is never handed over
        std::fs::write(kept(&d), b"evil").unwrap();
        assert_eq!(state_in(&d, &sha), "old");
        assert!(read_in(&d, &sha).is_err());
        // beside the program: the right one is used without the internet, a wrong one is passed over
        std::fs::write(d.join(file_name(&sha)), &good).unwrap();
        install_in(&d, Some(&d), &sha, |_| panic!("no download needed")).unwrap();
        std::fs::write(d.join(file_name(&sha)), b"evil").unwrap();
        install_in(&d, Some(&d), &sha, |_| Ok(good.clone())).unwrap();
        assert_eq!(state_in(&d, &sha), "ready");
        let _ = std::fs::remove_dir_all(&d);
    }
}
