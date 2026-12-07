/*
 * Automatická aktualizácia: hra pri štarte (len aplikácia Android/Windows) pozrie najnovšiu verziu
 * v GitHub Releases. Ak je novšia, v menu sa ukáže tlačidlo „Aktualizovať“:
 *  - Android: doplnok OravaApp stiahne APK a otvorí systémový inštalátor (používateľ potvrdí),
 *  - Windows: príkaz `aktualizovat` (src-tauri/src/lib.rs) stiahne inštalátor, spustí ho a hru zavrie,
 *  - Linux (AppImage): ten istý príkaz stiahne nový AppImage, nahradí ním spustený súbor a hru spustí znova.
 * Releases vytvára CI pri každom nahratí do main (.github/workflows/build.yml).
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const APP_VERSION = __APP_VERSION__;
const API = 'https://api.github.com/repos/malecpte-prog/plachetnica-orava/releases/latest';

type OravaPlugin = {
  installUpdate(o: { url: string }): Promise<void>;
  addListener(e: 'progress', f: (d: { p: number }) => void): Promise<PluginListenerHandle>;
};
const OravaApp = registerPlugin<OravaPlugin>('OravaApp');
type Tauri = { core: { invoke(c: string, a?: Record<string, unknown>): Promise<unknown> } };
const tauri = () => (window as unknown as { __TAURI__?: Tauri }).__TAURI__;

export interface Update { ver: string; url: string; mb: number }

/** porovnanie verzií 0.1.17 > 0.1.9 */
export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

export async function checkUpdate(): Promise<Update | null> {
  const android = Capacitor.isNativePlatform(), win = !!tauri();
  if ((!android && !win) || APP_VERSION === 'dev') return null;
  try {
    const r = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const j = (await r.json()) as { tag_name: string; assets: { name: string; browser_download_url: string; size: number }[] };
    const ver = j.tag_name.replace(/^v/, '');
    if (!newer(ver, APP_VERSION)) return null;
    const os = android ? 'android' : String(await tauri()!.core.invoke('platforma').catch(() => 'windows'));
    const end = os === 'android' ? '.apk' : os === 'linux' ? '.AppImage' : '-instalator.exe';
    const a = j.assets.find((x) => x.name.endsWith(end));
    return a ? { ver, url: a.browser_download_url, mb: a.size / 1048576 } : null;
  } catch {
    return null; // bez internetu: nič
  }
}

/** stiahne a spustí inštaláciu; msg = priebežné hlásenia pre hráča */
export async function installUpdate(u: Update, msg: (t: string) => void): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const h = await OravaApp.addListener('progress', (d) => msg('Sťahujem verziu ' + u.ver + '… ' + d.p + ' %'));
    try {
      msg('Sťahujem verziu ' + u.ver + '…');
      await OravaApp.installUpdate({ url: u.url });
      msg('Potvrď inštaláciu v okne systému Android.');
    } catch (e) {
      const t = String((e as Error)?.message ?? e);
      msg(t.includes('povolenie') ? 'Povoľ hre „Inštalovať neznáme aplikácie“, vráť sa a stlač „Aktualizovať“ znova.' : 'Aktualizácia zlyhala: ' + t);
    } finally {
      h.remove();
    }
  } else if (tauri()) {
    const lin = u.url.endsWith('.AppImage');
    msg('Sťahujem verziu ' + u.ver + ' (' + u.mb.toFixed(0) + ' MB)… ' + (lin ? 'hra sa potom spustí znova v novej verzii.' : 'hra sa potom zavrie a spustí sa inštalátor.'));
    try {
      await tauri()!.core.invoke('aktualizovat', { url: u.url });
    } catch (e) {
      msg('Aktualizácia zlyhala: ' + String(e));
    }
  }
}
