/// tlačidlo „Ukončiť hru“ v menu
#[tauri::command]
fn ukoncit(app: tauri::AppHandle) {
  app.exit(0);
}

/// automatická aktualizácia: stiahne inštalátor novej verzie z GitHub Releases (curl.exe je súčasťou Windows 10/11),
/// spustí ho a hru ukončí, aby inštalátor mohol prepísať súbory
#[tauri::command]
async fn aktualizovat(app: tauri::AppHandle, url: String) -> Result<(), String> {
  const ALLOWED: &str = "https://github.com/malecpte-prog/plachetnica-orava/releases/download/";
  if !url.starts_with(ALLOWED) || url.contains('"') || url.contains(' ') {
    return Err("neplatná adresa".into());
  }
  let path = std::env::temp_dir().join("Plachetnica-Orava-instalator.exe");
  let mut cmd = std::process::Command::new("curl.exe");
  cmd.args(["-L", "--fail", "-s", "-o"]).arg(&path).arg(&url);
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x0800_0000); // bez okna konzoly
  }
  let st = cmd.status().map_err(|e| format!("curl: {e}"))?;
  if !st.success() {
    return Err("sťahovanie zlyhalo".into());
  }
  std::process::Command::new(&path).spawn().map_err(|e| format!("inštalátor: {e}"))?;
  app.exit(0);
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![ukoncit, aktualizovat])
    .run(tauri::generate_context!())
    .expect("chyba pri spustení aplikácie");
}
