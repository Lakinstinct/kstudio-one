// Native commands live here. The UI only reaches them through apps/desktop/src/platform.ts.
//
// TODO(ML): add the background-removal command, for example:
//
//   #[tauri::command]
//   async fn remove_background(bytes: Vec<u8>) -> Result<Vec<u8>, String> { /* run the model, return PNG bytes */ }
//
// then register it in `generate_handler!` below and in capabilities if needed.

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![app_version])
        .run(tauri::generate_context!())
        .expect("error while running KStudio One");
}
