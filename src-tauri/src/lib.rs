use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
async fn save_export_file(
    app: tauri::AppHandle,
    filename: String,
    bytes: Vec<u8>,
    filter_name: String,
    extensions: Vec<String>,
) -> Result<Option<String>, String> {
    let ext_refs: Vec<&str> = extensions.iter().map(|s| s.as_str()).collect();
    let mut dialog = app.dialog().file().set_file_name(&filename);
    if !ext_refs.is_empty() {
        dialog = dialog.add_filter(&filter_name, &ext_refs);
    }

    let chosen = dialog.blocking_save_file();
    let Some(file_path) = chosen else {
        return Ok(None);
    };

    let path_buf = file_path
        .into_path()
        .map_err(|e| format!("Invalid save path: {e}"))?;

    std::fs::write(&path_buf, bytes).map_err(|e| format!("Failed to write file: {e}"))?;
    Ok(Some(path_buf.to_string_lossy().into_owned()))
}

#[tauri::command]
fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Only http:// and https:// URLs are allowed".to_string());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("Failed to open URL: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            save_export_file,
            open_external_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running FuseBeads Studio");
}
