//! The one door to the internet, and the switch that shuts it.
//!
//! Offline mode is a file, `~/.leonote/offline`: every Leonote process sees it the same moment (the app, the MCP
//! process an agent runs, a second window), with no settings to sync between them.
//!
//! With it there:
//! - every HTTP connection Leonote's own code makes goes through `builder()`, which points it at a proxy on a closed
//!   local port - the request fails before a byte leaves the computer. No other way to build a connection is used
//!   in the code (`no_other_door` below fails the build if one appears).
//! - the web views start with a dead proxy too (`webview_args()`, set before the first window): pages, videos,
//!   fetches from the app's own page and WebRTC reach nothing. This part takes effect at the next start.
//! - updates are not checked or downloaded (`update.rs`), plugins are not fetched, nothing is synced.

use std::path::PathBuf;

/// The closed port every connection is sent to while offline (discard; nothing listens there).
const DEAD: &str = "127.0.0.1:9";

fn flag() -> PathBuf { crate::store::leonote_dir().join("offline") }

/// Is offline mode on? Read from the file each time: switched in one process, the others follow at once.
pub fn offline() -> bool { flag().exists() }

pub fn set_offline(on: bool) -> Result<(), String> {
    let f = flag();
    if on {
        if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
        std::fs::write(&f, b"Leonote offline mode: while this file is here, Leonote makes no internet connections.\n").map_err(|e| e.to_string())
    } else if f.exists() {
        std::fs::remove_file(&f).map_err(|e| e.to_string())
    } else { Ok(()) }
}

/// The only way Leonote's code makes an HTTP client. Offline, it is pointed at a closed local port.
pub fn builder() -> ureq::AgentBuilder {
    let b = ureq::AgentBuilder::new();
    if offline() {
        if let Ok(p) = ureq::Proxy::new(format!("http://{DEAD}")) { return b.proxy(p); }
    }
    b
}

/// The web views' start-up flags: the usual ones, and offline a dead proxy for everything (the app's own pages,
/// served from *.localhost inside the process, are let through), no WebRTC that could go round it, no pings.
pub fn webview_args() -> String {
    let base = crate::webwin::BROWSER_ARGS;
    if !offline() { return base.to_string(); }
    format!("{base} --proxy-server=http://{DEAD} --proxy-bypass-list=*.localhost;localhost;127.0.0.1 --force-webrtc-ip-handling-policy=disable_non_proxied_udp --no-pings --disable-background-networking --dns-prefetch-disable")
}

/// Called first thing at start: the web views (WebView2 reads this for every one it makes) and any library that
/// honours the usual proxy variables get the same dead end.
pub fn apply_at_start() {
    if !offline() { return; }
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", webview_args());
    for k in ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"] { std::env::set_var(k, format!("http://{DEAD}")); }
    std::env::set_var("NO_PROXY", "localhost,127.0.0.1,.localhost");
}

/// The error a feature that needs the internet gives while offline.
pub const OFF: &str = "Leonote is in offline mode - Settings › App › Offline mode turns it off.";

#[tauri::command]
pub fn offline_get() -> bool { offline() }

#[tauri::command]
pub fn offline_set(on: bool) -> Result<bool, String> { set_offline(on)?; Ok(offline()) }

#[cfg(test)]
mod tests {
    /// Every connection goes through `builder()`: no file but this one may make a client another way.
    #[test]
    fn no_other_door() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let banned = ["ureq::AgentBuilder::new(", "ureq::get(", "ureq::post(", "ureq::put(", "ureq::delete(", "ureq::request(", "ureq::agent(", "reqwest::"];
        let mut bad = vec![];
        for e in std::fs::read_dir(&dir).unwrap().flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("rs") || p.file_name().unwrap() == "net.rs" { continue; }
            let text = std::fs::read_to_string(&p).unwrap();
            for b in banned { if text.contains(b) { bad.push(format!("{} uses {b}", p.display())); } }
        }
        assert!(bad.is_empty(), "a connection made outside net::builder(): {bad:?}");
    }

    #[test]
    fn offline_points_everything_at_a_closed_port() {
        let d = std::env::temp_dir().join(format!("leonote-net-{}", std::process::id()));
        std::env::set_var("LEONOTE_DIR", &d);
        super::set_offline(true).unwrap();
        assert!(super::offline());
        assert!(super::webview_args().contains("--proxy-server=http://127.0.0.1:9"));
        // a request through the builder fails at once, locally
        let r = super::builder().timeout(std::time::Duration::from_secs(5)).build().get("https://example.com/").call();
        assert!(r.is_err());
        super::set_offline(false).unwrap();
        assert!(!super::offline());
        assert!(!super::webview_args().contains("proxy-server"));
        let _ = std::fs::remove_dir_all(&d);
    }
}
