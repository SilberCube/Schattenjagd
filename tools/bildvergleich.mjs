/**
 * Automatische Bildprüfung der Modellstadt: feste Kamerapunkte je Karte fotografieren (über tools/shot.mjs,
 * Sommer, trocken, 13 Uhr) und mit dem letzten gespeicherten Stand vergleichen. Gibt je Foto eine Zahl aus
 * und markiert geänderte Bildbereiche – so lässt sich ohne Hinsehen prüfen, ob eine Änderung nur dort wirkt,
 * wo sie soll, und erst dann gezielt ein Foto ansehen.
 *
 *   node tools/bildvergleich.mjs <nebelhafen|nebelinsel|felsenburg|alle> [--neu] [--uebernehmen] [--hour=13] [--quality=2]
 *
 * --neu          Referenz neu aufnehmen (ohne Vergleich)
 * --uebernehmen  nach dem Vergleich den aktuellen Stand als neue Referenz speichern
 * Ablage: tools/.bildvergleich/<karte>/{referenz,jetzt,unterschied}/ (nicht im Repo).
 * Wolkenschatten sind abgeschaltet. Rauschen: Passanten, Vögel, Fahrzeuge und die Spielfiguren bewegen sich – einzelne Kacheln mit
 * kleinen Werten sind normal; „geändert“ heißt eine Kachel erst ab SCHWELLE.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split(/=(.*)/s).slice(0, 2)));
const which = args.find((a) => !a.startsWith('--'));
if (!which) {
  console.error('Aufruf: node tools/bildvergleich.mjs <nebelhafen|nebelinsel|felsenburg|alle> [--neu] [--uebernehmen]');
  process.exit(1);
}
const maps = which === 'alle' ? ['nebelhafen', 'nebelinsel', 'felsenburg'] : [which];

/** Feste Kamerapunkte als Anteil der Karte (gleich für alle Karten): Übersicht und zwei Nahblicke. */
const SHOTS = ['50%,50%,70%,55,0,uebersicht', '35%,40%,10%,35,30,nah-a', '65%,62%,10%,35,-120,nah-b', '50%,30%,22%,45,180,mitte'];
const W = 960;
const H = 600;
/** Nur die Modellstadt links vergleichen (rechts steht die Seitenleiste mit zufälligen Feldnummern). */
const CROP = 600;
const GRID = 6;
const SCHWELLE = 14;

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('Das Paket „sharp“ fehlt (node_modules) – Vergleich nicht möglich.');
  process.exit(1);
}

async function pixels(file) {
  const n = CROP / 4;
  const { data } = await sharp(file).extract({ left: 0, top: 0, width: CROP, height: H }).resize(n, Math.round((H / CROP) * n)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: n, h: Math.round((H / CROP) * n) };
}

async function compare(refFile, nowFile, outFile) {
  const a = await pixels(refFile);
  const b = await pixels(nowFile);
  const tiles = Array.from({ length: GRID * GRID }, () => ({ sum: 0, n: 0 }));
  let total = 0;
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const i = (y * a.w + x) * 3;
      const d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3;
      total += d;
      const t = tiles[Math.min(GRID - 1, Math.floor((y / a.h) * GRID)) * GRID + Math.min(GRID - 1, Math.floor((x / a.w) * GRID))];
      t.sum += d;
      t.n++;
    }
  }
  const means = tiles.map((t) => t.sum / Math.max(1, t.n));
  const changed = means.map((m, i) => ({ m, i })).filter((t) => t.m >= SCHWELLE);
  // Unterschiedsbild: aktuelles Foto, geänderte Kacheln rot umrandet
  const tw = CROP / GRID;
  const th = H / GRID;
  const boxes = changed
    .map(({ m, i }) => `<rect x="${(i % GRID) * tw + 2}" y="${Math.floor(i / GRID) * th + 2}" width="${tw - 4}" height="${th - 4}" fill="none" stroke="red" stroke-width="3"/><text x="${(i % GRID) * tw + 8}" y="${Math.floor(i / GRID) * th + 22}" fill="red" font-size="16" font-family="sans-serif">${m.toFixed(0)}</text>`)
    .join('');
  await sharp(nowFile)
    .extract({ left: 0, top: 0, width: CROP, height: H })
    .composite([{ input: Buffer.from(`<svg width="${CROP}" height="${H}">${boxes}</svg>`), top: 0, left: 0 }])
    .jpeg({ quality: 80 })
    .toFile(outFile);
  return { mean: total / (a.w * a.h), max: Math.max(...means), changed };
}

let anyChange = false;
for (const map of maps) {
  const base = join(root, 'tools', '.bildvergleich', map);
  const ref = join(base, 'referenz');
  const now = join(base, 'jetzt');
  const diff = join(base, 'unterschied');
  for (const d of [now, diff]) {
    rmSync(d, { recursive: true, force: true });
    mkdirSync(d, { recursive: true });
  }
  const r = spawnSync(
    process.execPath,
    [join(root, 'tools', 'shot.mjs'), map, now, ...SHOTS, `--size=${W}x${H}`, '--season=sommer', `--hour=${opt.hour ?? 13}`, `--quality=${opt.quality ?? 2}`, '--eval=(() => { const s = window.__szene; s.weather.rainAt = () => 0; const c = globalThis.__clouds; if (c) Object.defineProperty(c.uCloudAmt, "value", { get: () => 0, set() {}, configurable: true }); return true; })()'],
    { cwd: root, encoding: 'utf8', timeout: 300000 },
  );
  if (r.status !== 0) {
    console.error(`${map}: Fotos fehlgeschlagen\n${r.stdout}\n${r.stderr}`);
    process.exitCode = 1;
    continue;
  }
  for (const line of r.stdout.split('\n')) if (line.includes('Dreiecke') || line.includes('Fehler')) console.log(`${map}: ${line.replace(/^.*[\\/](?=[^\\/]*\.jpg)/, '')}`);
  if ('neu' in opt || !existsSync(ref)) {
    rmSync(ref, { recursive: true, force: true });
    cpSync(now, ref, { recursive: true });
    console.log(`${map}: Referenz gespeichert (${ref})`);
    continue;
  }
  for (const f of readdirSync(now).filter((f) => f.endsWith('.jpg'))) {
    if (!existsSync(join(ref, f))) {
      console.log(`${map}/${f}: keine Referenz`);
      continue;
    }
    const c = await compare(join(ref, f), join(now, f), join(diff, f));
    const verdict = c.changed.length ? `GEÄNDERT in ${c.changed.length} von ${GRID * GRID} Kacheln` : 'unverändert';
    if (c.changed.length) anyChange = true;
    console.log(`${map}/${f}: Ø ${c.mean.toFixed(1)}, stärkste Kachel ${c.max.toFixed(1)} → ${verdict}${c.changed.length ? ` (Bild: ${join(diff, f)})` : ''}`);
  }
  if ('uebernehmen' in opt) {
    rmSync(ref, { recursive: true, force: true });
    cpSync(now, ref, { recursive: true });
    console.log(`${map}: aktueller Stand als Referenz übernommen`);
  }
}
if (anyChange) console.log('Hinweis: geänderte Kacheln im Unterschiedsbild rot umrandet (Zahl = mittlere Abweichung 0–255).');
