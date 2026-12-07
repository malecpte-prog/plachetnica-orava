/*
 * Test výkonu: kamera prejde pevnú trasu (otvorená voda, Námestovo, hrádza, pod hrádzou) pri jasnom
 * poludní a meria čas snímky. Spúšťa sa z vývojárskeho menu (pauza) alebo v konzole orava.dbg.bench().
 * Výsledok sa ukáže na obrazovke a uloží (localStorage 'orava.bench'), aby sa dal porovnať s predošlým.
 */
export interface BenchSeg { name: string; avg: number; p95: number; worst: number }
export interface BenchResult { ver: string; level: number; w: number; h: number; segs: BenchSeg[]; avg: number; date: string }
/** main.ts sem vloží spúšťač (potrebuje kameru a slučku kreslenia) */
export const BENCH: { start?: () => void; running: boolean } = { running: false };

export function benchStats(name: string, ft: number[]): BenchSeg {
  const s = [...ft].sort((a, b) => a - b), n = Math.max(1, s.length);
  const avg = s.reduce((a, b) => a + b, 0) / n;
  return { name, avg, p95: s[Math.min(n - 1, Math.floor(n * 0.95))] ?? 0, worst: s[n - 1] ?? 0 };
}

export function benchText(r: BenchResult, prev: BenchResult | null): string {
  const f = (ms: number) => (1000 / Math.max(ms, 0.1)).toFixed(0);
  const lines = ['Test výkonu – úroveň ' + r.level + ', ' + r.w + '×' + r.h + ' px'];
  for (const s of r.segs) {
    const p = prev?.segs.find((q) => q.name === s.name);
    lines.push(s.name + ': ' + s.avg.toFixed(1) + ' ms (' + f(s.avg) + ' fps), 95 % ≤ ' + s.p95.toFixed(1) + ' ms' + (p ? ' · predtým ' + p.avg.toFixed(1) + ' ms' : ''));
  }
  lines.push('Spolu: ' + r.avg.toFixed(1) + ' ms (' + f(r.avg) + ' fps)' + (prev ? ' · predtým ' + prev.avg.toFixed(1) + ' ms (v' + prev.ver + ', úr. ' + prev.level + ')' : ''));
  return lines.join('\n');
}
