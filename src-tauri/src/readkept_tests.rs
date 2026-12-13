//! A damaged data file is copied aside before the app's empty stand-in can be saved over it.
use super::*;

#[test]
fn an_unreadable_file_is_kept_once_before_anything_is_saved_over_it() {
    let d = std::env::temp_dir().join(format!("leonote-readkept-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    let broken = |d: &Path| std::fs::read_dir(d).unwrap().filter_map(|e| e.ok()).filter(|e| e.file_name().to_string_lossy().contains(".broken ")).count();

    let good = d.join("habits.json");
    std::fs::write(&good, r#"{"a":1}"#).unwrap();
    assert_eq!(read_kept(&good, |v| v.is_object()), Some(json!({"a":1})));
    assert_eq!(broken(&d), 0, "a good file is left alone");

    let torn = d.join("recurring.json");
    std::fs::write(&torn, r#"{"a":1, "b"#).unwrap();
    assert_eq!(read_kept(&torn, |_| true), None);
    assert_eq!(broken(&d), 1, "a torn file is copied aside");
    assert_eq!(read_kept(&torn, |_| true), None);
    assert_eq!(broken(&d), 1, "once per file per run, not at every load");

    let shape = d.join("positions.json");
    std::fs::write(&shape, "[1,2]").unwrap();
    assert_eq!(read_kept(&shape, |v| v.is_object()), None);
    assert_eq!(broken(&d), 2, "the wrong shape counts as unreadable");

    assert_eq!(read_kept(&d.join("missing.json"), |_| true), None);
    std::fs::write(d.join("empty.json"), "").unwrap();
    assert_eq!(read_kept(&d.join("empty.json"), |_| true), None);
    assert_eq!(broken(&d), 2, "a missing or empty file has nothing to keep");
    let _ = std::fs::remove_dir_all(&d);
}
