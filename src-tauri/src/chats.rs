//! The Assistant's archived and deleted chats, one file each: <data dir>/chats/<id>.json.
//! The chats in use stay in the settings (aiThreads, aiThreadsClosed), which are rewritten whole at every
//! change; what is only kept is out of there, so any number of them costs nothing until the list is opened.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub fn chats_dir(dir: &Path) -> PathBuf { dir.join("chats") }

/// The id becomes a file name: nothing in it that climbs out of the folder or means something to a file system.
fn file_of(dir: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.len() > 64 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
        return Err("not a chat's id".into());
    }
    Ok(chats_dir(dir).join(format!("{id}.json")))
}

/// Every kept chat whole, with the size of its file. The file's name is the id, whatever is written inside.
// ponytail: all of them read at once when the list opens (a search looks into every message); an index once someone has thousands
pub fn list(dir: &Path) -> Vec<Value> {
    let Ok(rd) = std::fs::read_dir(chats_dir(dir)) else { return Vec::new() };
    rd.flatten().filter_map(|e| {
        let p = e.path();
        let id = p.file_stem()?.to_str()?.to_string();
        if p != file_of(dir, &id).ok()? || !e.file_type().ok()?.is_file() { return None; }
        let bytes = std::fs::read(&p).ok()?;
        let mut v: Value = serde_json::from_slice(&bytes).ok()?;
        let o = v.as_object_mut()?;
        o.insert("id".into(), json!(id));
        o.insert("size".into(), json!(bytes.len()));
        Some(v)
    }).collect()
}

pub fn write(dir: &Path, mut chat: Value) -> Result<u64, String> {
    let o = chat.as_object_mut().ok_or("a chat must be an object")?;
    o.remove("size"); // the list's own
    let p = file_of(dir, o.get("id").and_then(|v| v.as_str()).unwrap_or(""))?;
    let body = chat.to_string();
    std::fs::create_dir_all(chats_dir(dir)).map_err(|e| format!("create the chats folder: {e}"))?;
    crate::vault::write_atomic(&p, body.as_bytes()).map_err(|e| format!("write chat: {e}"))?;
    Ok(body.len() as u64)
}

pub fn remove(dir: &Path, id: &str) -> Result<(), String> {
    match std::fs::remove_file(file_of(dir, id)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("delete chat: {e}")),
        _ => Ok(()),
    }
}

#[tauri::command]
pub async fn chats_list(state: tauri::State<'_, crate::AppState>) -> Result<Value, String> {
    let dir = &state.paths.dir;
    Ok(json!({ "dir": chats_dir(dir).to_string_lossy(), "chats": list(dir) }))
}

#[tauri::command]
pub async fn chat_write(chat: Value, state: tauri::State<'_, crate::AppState>) -> Result<u64, String> {
    write(&state.paths.dir, chat)
}

#[tauri::command]
pub async fn chat_remove(id: String, state: tauri::State<'_, crate::AppState>) -> Result<(), String> {
    remove(&state.paths.dir, &id)
}

/// The folder in Explorer (made if no chat was kept yet).
#[tauri::command]
pub async fn chats_reveal(state: tauri::State<'_, crate::AppState>) -> Result<(), String> {
    let d = chats_dir(&state.paths.dir);
    std::fs::create_dir_all(&d).map_err(|e| format!("create the chats folder: {e}"))?;
    tauri_plugin_opener::reveal_item_in_dir(d).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_chat_is_kept_listed_and_removed_and_an_id_cannot_leave_the_folder() {
        let d = std::env::temp_dir().join(format!("leonote-chats-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        assert!(list(&d).is_empty());
        let n = write(&d, json!({ "id": "t1a", "title": "Osaka", "size": 5, "msgs": [{ "role": "user", "content": "plan" }] })).unwrap();
        std::fs::write(chats_dir(&d).join("broken.json"), "{").unwrap();
        let all = list(&d);
        assert_eq!(all.len(), 1);
        assert_eq!(all[0]["title"], "Osaka");
        assert_eq!(all[0]["size"], n);
        for bad in ["", "../x", "a/b", "a\\b", "c:x", "a.b"] {
            assert!(write(&d, json!({ "id": bad })).is_err(), "{bad}");
            assert!(remove(&d, bad).is_err(), "{bad}");
        }
        remove(&d, "t1a").unwrap();
        remove(&d, "t1a").unwrap(); // gone already: fine
        assert!(list(&d).is_empty());
        let _ = std::fs::remove_dir_all(&d);
    }
}
