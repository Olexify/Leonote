fn main() {
    // Windows looks for the system's DLLs next to the program first, and the portable exe often sits in Downloads:
    // a dwmapi.dll dropped beside it would run as Leonote. System32 only.
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bins=/DEPENDENTLOADFLAG:0x800");
    }
    // The exe's own details say "Olexify". tauri.conf.json keeps "Olexify.dev": the Windows installer names its registry
    // key after the publisher and finds the copy someone already has (and its folder) there.
    if std::env::var_os("TAURI_CONFIG").is_none() { std::env::set_var("TAURI_CONFIG", r#"{"bundle":{"publisher":"Olexify"}}"#); }
    tauri_build::build()
}
