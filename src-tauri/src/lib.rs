/// tlačidlo „Ukončiť hru“ v menu
#[tauri::command]
fn ukoncit(app: tauri::AppHandle) {
  app.exit(0);
}

/// na ktorom systéme hra beží ("windows" / "linux") – podľa toho sa vyberie súbor aktualizácie
#[tauri::command]
fn platforma() -> &'static str {
  if cfg!(windows) { "windows" } else { "linux" }
}

const ALLOWED: &str = "https://github.com/malecpte-prog/plachetnica-orava/releases/download/";

fn stiahni(url: &str, path: &std::path::Path) -> Result<(), String> {
  if !url.starts_with(ALLOWED) || url.contains('"') || url.contains(' ') {
    return Err("neplatná adresa".into());
  }
  #[cfg(windows)]
  let mut cmd = std::process::Command::new("curl.exe");
  #[cfg(not(windows))]
  let mut cmd = std::process::Command::new("curl");
  cmd.args(["-L", "--fail", "-s", "-o"]).arg(path).arg(url);
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x0800_0000); // bez okna konzoly
  }
  let st = cmd.status().map_err(|e| format!("curl: {e}"))?;
  if !st.success() {
    return Err("sťahovanie zlyhalo".into());
  }
  Ok(())
}

/// automatická aktualizácia z GitHub Releases:
/// Windows – stiahne inštalátor (curl.exe je súčasťou Windows 10/11), spustí ho a hru ukončí;
/// Linux – AppImage: stiahne novú verziu vedľa seba, nahradí ňou spustený súbor ($APPIMAGE), spustí ju a starú ukončí.
#[tauri::command]
async fn aktualizovat(app: tauri::AppHandle, url: String) -> Result<(), String> {
  #[cfg(windows)]
  {
    let path = std::env::temp_dir().join("Plachetnica-Orava-instalator.exe");
    stiahni(&url, &path)?;
    std::process::Command::new(&path).spawn().map_err(|e| format!("inštalátor: {e}"))?;
  }
  #[cfg(not(windows))]
  {
    let cur = std::env::var_os("APPIMAGE")
      .map(std::path::PathBuf::from)
      .ok_or("hra nebeží ako AppImage – nový balík .deb nainštaluj ručne z GitHub Releases")?;
    let tmp = cur.with_extension("novy");
    stiahni(&url, &tmp)?;
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755)).map_err(|e| format!("práva: {e}"))?;
    std::fs::rename(&tmp, &cur).map_err(|e| format!("nahradenie: {e}"))?;
    std::process::Command::new(&cur).spawn().map_err(|e| format!("spustenie: {e}"))?;
  }
  app.exit(0);
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  // Linux: s ovládačom NVIDIA kreslí WebKitGTK cez DMA-BUF často prázdne (biele/čierne) okno,
  // na Waylande navyše pomáha vypnúť explicitnú synchronizáciu (odporúčanie Tauri „Linux graphics issues“)
  #[cfg(target_os = "linux")]
  if std::path::Path::new("/proc/driver/nvidia").exists() {
    for k in ["WEBKIT_DISABLE_DMABUF_RENDERER", "__NV_DISABLE_EXPLICIT_SYNC"] {
      if std::env::var_os(k).is_none() {
        std::env::set_var(k, "1");
      }
    }
  }
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![ukoncit, platforma, aktualizovat])
    .run(tauri::generate_context!())
    .expect("chyba pri spustení aplikácie");
}
