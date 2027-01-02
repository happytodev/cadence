//! Cadence desktop shell (Tauri v2).
//!
//! It embeds the very same static app the PWA serves — no second code base. The web
//! view is the system one (WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux),
//! so the whole thing weighs a dozen megabytes instead of a browser.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // in-app updates: check GitHub Releases' latest.json, verify the minisign
        // signature with the pubkey from tauri.conf.json, install, then relaunch
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("error while running Cadence");
}
