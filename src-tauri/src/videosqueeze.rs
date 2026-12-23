//! A video of the vault made smaller with ffmpeg - the user's own, or the
//! optional module. The copy is written beside the original under a hidden
//! name (one per video, so a try cut short is written over by the next, never
//! piled up) and gets its own name only once it is whole: as long as the
//! original, to a second. The original is not touched here; the page moves or
//! deletes it afterwards, as the user chose.

use serde_json::{json, Value};
use std::io::{BufRead, Read};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

/// The one running: its number and ffmpeg itself, so Cancel can end it. (None = cancelled or not started.)
static RUNNING: Mutex<Option<(u64, Option<Child>)>> = Mutex::new(None);

/// What ffmpeg may open: files only, and only as real video containers. A "video" that is really a playlist could
/// name a network share (to ffmpeg that is a file too), and Windows would sign in to it.
const ONLY: [&str; 4] = ["-protocol_whitelist", "file", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,mpegvideo,flv,ogg,asf"];

/// A new, empty file for the copy. A leftover goes first - a link itself, never what it points at.
fn fresh(part: &Path) -> Result<(), String> {
    if part.symlink_metadata().is_ok() { std::fs::remove_file(part).map_err(|e| e.to_string())?; }
    std::fs::OpenOptions::new().write(true).create_new(true).open(part).map(|_| ()).map_err(|e| e.to_string())
}

/// What the user chose.
#[derive(serde::Deserialize, Clone, Copy, Default)]
#[serde(default)]
pub struct How {
    /// the short side at most this many pixels (never enlarged)
    pub short: u32,
    pub crf: u32,
    /// at most this many frames a second (0: as they are)
    pub fps: u32,
    /// the sound in kbit/s: 0 for none; under 100 it is mono
    pub sound: u32,
    /// take longer for a smaller file
    pub slow: bool,
}

/// ffmpeg's arguments. The size is by the short side, whichever way the video lies.
pub fn args(input: &str, output: &str, how: &How) -> Vec<String> {
    let s = how.short.clamp(120, 100_000);
    let mut vf = format!("scale='if(gt(iw,ih),-2,trunc(min(iw,{s})/2)*2)':'if(gt(iw,ih),trunc(min(ih,{s})/2)*2,-2)'");
    if how.fps > 0 { vf = format!("fps='min(source_fps,{})',{vf}", how.fps.clamp(1, 240)); }
    let mut a: Vec<String> = ["-y", "-hide_banner", "-loglevel", "error", "-nostats", "-progress", "pipe:1", ONLY[0], ONLY[1], ONLY[2], ONLY[3], "-i", input, "-map", "0:v:0", "-map_metadata", "0", "-vf", &vf, "-c:v", "libx264", "-preset", if how.slow { "slow" } else { "fast" }, "-crf"].map(String::from).to_vec();
    a.push(how.crf.clamp(16, 35).to_string());
    if how.sound > 0 {
        let k = how.sound.clamp(32, 320);
        a.extend(["-map", "0:a?", "-c:a", "aac", "-b:a"].map(String::from));
        a.push(format!("{k}k"));
        if k < 100 { a.extend(["-ac", "1"].map(String::from)); }
    }
    a.extend(["-pix_fmt", "yuv420p", "-movflags", "+faststart", "-f", "mp4", output].map(String::from));
    a
}

/// Is the copy as long as the original? Only then may anything happen to the original.
pub fn whole(before: f64, after: f64) -> bool { before > 0.0 && after > 0.0 && (before - after).abs() <= (before * 0.01).clamp(1.0, 5.0) }

fn length(ff: &Path, file: &Path) -> f64 {
    let mut c = Command::new(ff);
    c.arg("-hide_banner").args(ONLY).arg("-i").arg(file).stdin(Stdio::null());
    crate::external::hidden(&mut c);
    c.output().map(|o| crate::videoai::parse_quiet(&String::from_utf8_lossy(&o.stderr)).0).unwrap_or(0.0)
}

/// Make `src` smaller into `part`; `on` hears how far it is (0..1). The part is removed when anything goes wrong.
fn squeeze(ff: &Path, src: &Path, part: &Path, how: &How, id: u64, on: impl Fn(f64)) -> Result<(), String> {
    let total = length(ff, src);
    if total <= 0.0 { return Err("ffmpeg can't tell how long this video is".into()); }
    fresh(part)?;
    let mut c = Command::new(ff);
    c.args(args(&src.to_string_lossy(), &part.to_string_lossy(), how)).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // no window, and behind everything else the computer is doing
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000 | 0x0000_4000); }
    let (out, mut err) = {
        let mut g = crate::lock(&RUNNING);
        let Some((n, slot)) = g.as_mut().filter(|(n, _)| *n == id) else { let _ = std::fs::remove_file(part); return Err("cancelled".into()) };
        let _ = n;
        let mut child = c.spawn().map_err(|e| { let _ = std::fs::remove_file(part); format!("ffmpeg did not start: {e}") })?;
        let pipes = (child.stdout.take().ok_or("no output")?, child.stderr.take().ok_or("no output")?);
        *slot = Some(child);
        pipes
    };
    let said = std::thread::spawn(move || { let mut s = String::new(); let _ = err.read_to_string(&mut s); s });
    for l in std::io::BufReader::new(out).lines().map_while(Result::ok) {
        if let Some(us) = l.strip_prefix("out_time_us=").and_then(|v| v.trim().parse::<f64>().ok()) { on((us / 1e6 / total).clamp(0.0, 1.0)); }
    }
    let child = crate::lock(&RUNNING).as_mut().filter(|(n, _)| *n == id).and_then(|(_, c)| c.take());
    let done = match child {
        None => Err("cancelled".to_string()),
        Some(mut ch) => {
            let ok = ch.wait().map(|s| s.success()).unwrap_or(false);
            let why = said.join().unwrap_or_default();
            if !ok { Err(why.lines().last().unwrap_or("ffmpeg stopped").to_string()) }
            else if !whole(total, length(ff, part)) { Err("the copy came out shorter than the original, so it was thrown away".into()) }
            else { Ok(()) }
        }
    };
    if done.is_err() { let _ = std::fs::remove_file(part); }
    done
}

/// A smaller copy of the video `rel`, as MP4 beside it: { path, before, after }, or { kept: true } when it
/// would hardly be smaller. `video:squeeze` events tell how far it is.
#[tauri::command]
pub async fn video_squeeze(app: tauri::AppHandle, rel: String, how: How, id: u64, state: tauri::State<'_, crate::AppState>) -> Result<Value, String> {
    use tauri::Emitter;
    if crate::vault::is_guest(&rel) { return Err("that file is outside the vault".into()); }
    let src = crate::vault::resolve_file(&state.paths.vault, &rel)?;
    if !src.is_file() { return Err("that file is not there any more".into()); }
    {
        let mut g = crate::lock(&RUNNING);
        if g.is_some() { return Err("another video is being compressed".into()); }
        *g = Some((id, None));
    }
    let r = tauri::async_runtime::spawn_blocking(move || {
        let ff = crate::external::tool_path("ffmpeg", None).ok_or("ffmpeg is not on this computer - Settings › Optional modules can install it")?;
        let dir = src.parent().ok_or("no folder")?.to_path_buf();
        let name = src.file_name().and_then(|n| n.to_str()).ok_or("no name")?.to_string();
        let part = dir.join(format!(".{name}.smaller.part"));
        let before = std::fs::metadata(&src).map_err(|e| e.to_string())?.len();
        squeeze(&ff, &src, &part, &how, id, |p| { let _ = app.emit_to("main", "video:squeeze", json!({ "id": id, "p": p })); })?;
        let after = std::fs::metadata(&part).map_err(|e| e.to_string())?.len();
        if after as f64 >= before as f64 * 0.95 { let _ = std::fs::remove_file(&part); return Ok(json!({ "kept": true })); }
        let stem = name.rfind('.').filter(|i| *i > 0).map_or(name.as_str(), |i| &name[..i]);
        let to = crate::clip::free_name(&dir, &format!("{stem} (compressed).mp4"));
        std::fs::rename(&part, &to).map_err(|e| { let _ = std::fs::remove_file(&part); e.to_string() })?;
        let got = to.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        let path = match rel.rfind('/') { Some(i) => format!("{}/{}", &rel[..i], got), None => got };
        Ok::<Value, String>(json!({ "path": path, "before": before, "after": after }))
    }).await.map_err(|e| e.to_string());
    *crate::lock(&RUNNING) = None;
    r?
}

/// Leonote is closing: the copy under way ends with it, and its unfinished file goes.
pub fn stop() {
    let id = crate::lock(&RUNNING).as_ref().map(|(n, _)| *n);
    if let Some(id) = id { video_squeeze_cancel(id); std::thread::sleep(std::time::Duration::from_millis(150)); }
}

#[tauri::command]
pub fn video_squeeze_cancel(id: u64) {
    let mut g = crate::lock(&RUNNING);
    if let Some((n, child)) = g.as_mut() {
        if *n != id { return; }
        if let Some(mut c) = child.take() { let _ = c.kill(); let _ = c.wait(); }
        *n = 0; // not started yet: it won't
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shorter_copy_is_not_whole() {
        assert!(whole(600.0, 600.4) && whole(3.0, 2.9));
        assert!(!whole(600.0, 590.0) && !whole(600.0, 0.0) && !whole(0.0, 0.0) && !whole(7200.0, 7180.0));
    }

    /// With ffmpeg here: a tall clip of odd size comes out smaller, whole and even-sided; a cancelled one leaves nothing.
    #[test]
    fn a_clip_is_made_smaller() {
        let Some(ff) = crate::external::tool_path("ffmpeg", None) else { return };
        let dir = std::env::temp_dir().join(format!("leonote-squeeze-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (src, part) = (dir.join("a.mkv"), dir.join(".a.mkv.smaller.part"));
        let made = Command::new(&ff).args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=406x721:r=30:d=3", "-f", "lavfi", "-i", "sine=d=3", "-c:v", "ffv1", "-c:a", "pcm_s16le"]).arg(&src).status();
        if !made.map(|s| s.success()).unwrap_or(false) { return; }
        *crate::lock(&RUNNING) = Some((7, None));
        let how = How { short: 240, crf: 26, sound: 160, ..Default::default() };
        let seen = std::cell::Cell::new(0.0);
        squeeze(&ff, &src, &part, &how, 7, |p| seen.set(p)).unwrap();
        assert!(seen.get() > 0.9);
        assert!(std::fs::metadata(&part).unwrap().len() < std::fs::metadata(&src).unwrap().len());
        let info = Command::new(&ff).arg("-i").arg(&part).output().unwrap();
        let said = String::from_utf8_lossy(&info.stderr).to_string();
        assert!(said.contains("240x426") && said.contains("30 fps") && said.contains("Audio: aac"), "{said}");
        // the user's own choice: fewer frames, no sound; asking for more frames than there are adds none
        for (fps, sound, want) in [(15, 0, "15 fps"), (60, 64, "30 fps")] {
            squeeze(&ff, &src, &part, &How { fps, sound, slow: true, ..how }, 7, |_| ()).unwrap();
            let said = String::from_utf8_lossy(&Command::new(&ff).arg("-i").arg(&part).output().unwrap().stderr).to_string();
            assert!(said.contains(want) && said.contains("Audio:") == (sound > 0) && (sound == 0 || said.contains("mono")), "{said}");
        }
        std::fs::remove_file(&part).unwrap();
        video_squeeze_cancel(7);
        assert_eq!(squeeze(&ff, &src, &part, &how, 7, |_| ()).unwrap_err(), "cancelled");
        assert!(!part.exists() && src.exists());
        *crate::lock(&RUNNING) = None;
        // a playlist called .mp4 is not opened, though the clip it names is right there
        std::fs::copy(&src, dir.join("real.mkv")).unwrap();
        let fake = dir.join("fake.mp4");
        for text in ["#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXTINF:3,\nreal.mkv\n#EXT-X-ENDLIST\n", "ffconcat version 1.0\nfile real.mkv\n"] {
            std::fs::write(&fake, text).unwrap();
            assert_eq!(length(&ff, &fake), 0.0);
            let o = Command::new(&ff).args(args(&fake.to_string_lossy(), &part.to_string_lossy(), &how)).output().unwrap();
            assert!(!o.status.success());
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A leftover, or a link planted under the copy's name: replaced, and what it pointed at stays as it was.
    #[test]
    fn the_copy_never_writes_through_a_link() {
        let dir = std::env::temp_dir().join(format!("leonote-fresh-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (other, part) = (dir.join("other.txt"), dir.join(".v.mp4.smaller.part"));
        std::fs::write(&other, "mine").unwrap();
        std::fs::hard_link(&other, &part).unwrap(); // needs no rights, unlike a symlink on Windows
        fresh(&part).unwrap();
        std::fs::write(&part, "copy").unwrap();
        assert_eq!(std::fs::read_to_string(&other).unwrap(), "mine");
        #[cfg(windows)] let linked = std::os::windows::fs::symlink_file(&other, dir.join("l")).is_ok();
        #[cfg(unix)] let linked = std::os::unix::fs::symlink(&other, dir.join("l")).is_ok();
        if linked {
            fresh(&dir.join("l")).unwrap();
            std::fs::write(dir.join("l"), "copy").unwrap();
            assert_eq!(std::fs::read_to_string(&other).unwrap(), "mine");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
