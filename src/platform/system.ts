/*
 * Systémové veci podľa platformy: zákaz uspávania obrazovky počas hry a ukončenie aplikácie.
 * Android (Capacitor): MainActivity drží obrazovku zapnutú, ukončenie cez doplnok OravaApp (OravaAppPlugin.java).
 * Windows a Linux (Tauri): príkaz „ukoncit“ (src-tauri/src/lib.rs). Prehliadač: Screen Wake Lock API.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

const OravaApp = registerPlugin<{ exit(): Promise<void> }>('OravaApp');

type WakeLock = { release(): Promise<void>; released?: boolean };
let lock: WakeLock | null = null;

/** obrazovka sa počas hry neuspí (prehliadač, Windows a Linux; Android to rieši natívne) */
export async function keepAwake(): Promise<void> {
  const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLock> } };
  if (!nav.wakeLock || (lock && !lock.released)) return;
  try {
    lock = await nav.wakeLock.request('screen');
  } catch {
    /* nepovolené (napr. skrytá karta) – skúsi sa znova pri ďalšom dotyku */
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) keepAwake();
});

/** dá sa aplikácia ukončiť tlačidlom? (v prehliadači nie) */
export function canExit(): boolean {
  return Capacitor.isNativePlatform() || !!(window as unknown as { __TAURI__?: unknown }).__TAURI__;
}

export function exitApp(): void {
  const tauri = (window as unknown as { __TAURI__?: { core: { invoke(c: string): Promise<unknown> } } }).__TAURI__;
  if (Capacitor.isNativePlatform()) OravaApp.exit().catch(() => {});
  else if (tauri) tauri.core.invoke('ukoncit').catch(() => window.close());
  else window.close();
}
