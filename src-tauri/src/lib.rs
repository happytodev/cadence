//! Cadence desktop shell (Tauri v2).
//!
//! It embeds the very same static app the PWA serves — no second code base. The web
//! view is the system one (WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux),
//! so the whole thing weighs a dozen megabytes instead of a browser.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Cadence");
}
