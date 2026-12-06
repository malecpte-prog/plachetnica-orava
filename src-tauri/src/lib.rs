/// tlačidlo „Ukončiť hru“ v menu
#[tauri::command]
fn ukoncit(app: tauri::AppHandle) {
  app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![ukoncit])
    .run(tauri::generate_context!())
    .expect("chyba pri spustení aplikácie");
}
