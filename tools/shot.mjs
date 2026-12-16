/**
 * Bildschirmfotos der Modellstadt ohne Browser-Fenster – für Sitzungen ohne Browser-Werkzeug
 * (z. B. die geplanten Blender-Sitzungen). Startet einen eigenen Vite-Server und ein unsichtbares
 * Chrome/Edge mit eigenem, leerem Profil: der Spielstand des Nutzers bleibt unberührt.
 *
 *   node tools/shot.mjs <karte> <ausgabeordner> "x,z,abstand,neigung,drehung[,name]" ...
 *
 * karte: nebelhafen | nebelinsel | felsenburg. Optionen: --hour=13 (Tageszeit), --size=640x400 (Standard; für Bilder an den Nutzer 1280x800),
 * --quality=2 (Grafikstufe), --season=sommer|winter|herbst|fruehling (Jahreszeit erzwingen, sonst Zufall je Partie), --eval="JS" (vor jedem Foto im Spiel ausführen; ein Ergebnis außer true wird
 * ausgegeben), --plan (Stadtplan statt Modellstadt: ein Foto, Name aus dem ersten Fotoeintrag),
 * --ui (3D mit sichtbarer Spieloberfläche: Umschlag geöffnet, Zugkarte nicht ausgeblendet), --start (nur Startseite).
 * x, z und abstand dürfen auch als Anteil der Karte stehen („50%“ = Kartenmitte).
 * Beispiel: node tools/shot.mjs felsenburg C:/tmp/bilder "900,300,160,25,-30,uebersicht"
 * Gibt je Foto Dateiname, Dreiecke, Zeichenaufrufe und Bilder/s aus.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split(/=(.*)/s).slice(0, 2)));
const [map, outDir, ...shots] = args.filter((a) => !a.startsWith('--'));
if (!map || !outDir || !shots.length) {
  console.error('Aufruf: node tools/shot.mjs <karte> <ausgabeordner> "x,z,abstand,neigung,drehung[,name]" ...');
  process.exit(1);
}
/** Wert mit „%“ = Anteil der Kartenbreite/-höhe (im Spiel ausgerechnet), sonst Karteneinheiten. */
const rel = (v, size) => (String(v).trim().endsWith('%') ? `(${size}) * ${Number(String(v).trim().slice(0, -1)) / 100}` : String(Number(v)));
const hour = Number(opt.hour ?? 13);
const quality = Number(opt.quality ?? 2);
const [W, H] = (opt.size ?? '640x400').split('x').map(Number);
const PORT = 5190 + Math.floor(Math.random() * 50);
const DBG = 9300 + Math.floor(Math.random() * 50);
const root = resolve(import.meta.dirname, '..');
mkdirSync(outDir, { recursive: true });

const browserExe = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => existsSync(p));
if (!browserExe) throw new Error('Kein Chrome/Edge gefunden');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = [];
const profile = mkdtempSync(join(tmpdir(), 'sj-shot-'));
const cleanup = () => {
  for (const c of children) {
    try {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/T', '/F']);
      else c.kill();
    } catch {}
  }
};
process.on('exit', cleanup);

async function waitHttp(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch {}
    await sleep(300);
  }
  throw new Error('Zeitüberschreitung: ' + url);
}

// 1. Vite
// (eigener Server neben einem schon laufenden `npm run dev` – Vite sperrt das sonst)
const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { cwd: root, stdio: 'ignore' });
children.push(vite);
await waitHttp(`http://127.0.0.1:${PORT}/`, 60000);

// 2. Browser (unsichtbar, WebGL per Software falls keine Grafikkarte)
const chrome = spawn(browserExe, [
  '--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`,
  '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: 'ignore' });
children.push(chrome);
await waitHttp(`http://127.0.0.1:${DBG}/json/version`, 30000);
const page = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find((t) => t.type === 'page');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
};
const cdp = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => {
  const m = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'JS-Fehler');
  return m.result?.result?.value;
};
const until = async (expr, ms, what) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await js(expr).catch(() => false)) return;
    await sleep(400);
  }
  const btn = await js(`[...document.querySelectorAll('button')].map(b => b.textContent.trim()).join(' | ')`).catch(() => '?');
  throw new Error('Zeitüberschreitung: ' + what + ' (Knöpfe: ' + String(btn).slice(0, 400) + ')');
};
const click = (text) => js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim().includes(${JSON.stringify(text)})); if (b) b.click(); return !!b; })()`);

try {
  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/${opt.season ? '?' + opt.season : ''}` });
  await until(`!!document.querySelector('button')`, 30000, 'Startseite');
  await js(`localStorage.setItem('schattenjagd.grafik', '${quality}')`);
  await cdp('Page.reload');
  await sleep(2000);
  await until(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Spiel starten'))`, 30000, 'Startseite');
  const mapLabel = { nebelhafen: 'Nebelhafen', nebelinsel: 'Nebelinsel', felsenburg: 'Felsenburg' }[map] ?? map;
  if (!(await click(mapLabel))) throw new Error('Karte nicht gefunden: ' + map);
  if ('start' in opt) {
    // --start: nur die Startseite fotografieren (Karte gewählt), Name aus dem ersten Fotoeintrag
    await sleep(1500);
    const name = (shots[0]?.split(',')[5] || 'start').trim();
    const shot = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    const file = join(outDir, `${name}.jpg`);
    writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
    console.log(file);
    process.exit(0);
  }
  if ('plan' in opt) {
    // --plan: Stadtplan (2D) statt Modellstadt – ein Foto der ganzen Karte, Name aus dem ersten Foto
    await click('Stadtplan');
    await click('Spiel starten');
    await sleep(1500);
    await click('Umschlag');
    await until(`!!document.querySelector('g.transit')`, 60000, 'Stadtplan');
    await sleep(2500);
    // --eval im Planmodus: z. B. viewBox der Karte auf einen Ausschnitt setzen
    if (opt.eval) {
      const r = await js(opt.eval);
      if (r !== true) console.log('eval:', JSON.stringify(r));
      await sleep(800);
    }
    const name = (shots[0].split(',')[5] || shots[0]).trim() || 'plan';
    const shot = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    const file = join(outDir, `${name}.jpg`);
    writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
    console.log(file);
    process.exit(0);
  }
  await click('Modellstadt 3D');
  await click('Spiel starten');
  await until(`!!window.__szene && !!window.__szene.city`, 120000, 'Modellstadt');
  await sleep(4000);
  // --ui: Oberfläche wie beim Spielen (Umschlag öffnen, Zugkarte und Einblendungen sichtbar lassen)
  if ('ui' in opt) { await click('Umschlag'); await sleep(1500); }
  await js(`window.__shotSetup = () => {
    const s = window.__szene;
    if (!${'ui' in opt}) document.querySelectorAll('body *').forEach(el => { const cs = getComputedStyle(el); if ((cs.position==='fixed'||cs.position==='absolute') && !el.closest('.board3d-host') && !el.querySelector('.board3d-host') && el.tagName!=='CANVAS') el.style.visibility='hidden'; });
    s.follow = false; s.following = false; s.flight = null; s.pendingFocus = null;
    if (s.quality.level !== ${quality}) { s.quality.level = ${quality}; s.applyQuality(${quality}); }
  }; true`);
  for (const [i, spec] of shots.entries()) {
    const [x, z, dist, pitch, yaw, name] = spec.split(',');
    const file = join(outDir, `${name || `shot-${i + 1}`}.jpg`);
    await js(`(() => { window.__shotSetup(); const s = window.__szene;
      const mw = s.map?.width ?? 1000, mh = s.map?.height ?? 1000;
      const p = ${Number(pitch)} * Math.PI / 180, y = ${Number(yaw)} * Math.PI / 180, tx = ${rel(x, 'mw')}, tz = ${rel(z, 'mh')}, d = ${rel(dist, 'Math.max(mw, mh)')};
      const ty = s.h ? s.h(tx, tz) : 0;
      s.controls.target.set(tx, ty, tz);
      s.camera.position.set(tx + Math.cos(p) * Math.sin(y) * d, ty + Math.sin(p) * d, tz + Math.cos(p) * Math.cos(y) * d);
      s.camera.lookAt(s.controls.target); s.controls.update(); return true; })()`);
    if (opt.eval) {
      const r = await js(opt.eval);
      if (r !== true && r !== undefined && r !== null) console.log(`eval: ${JSON.stringify(r)}`);
    }
    // Verteilung nah/fern braucht ein paar Bilder; Tageszeit direkt vor dem Foto (das Spiel setzt sie sonst zurück)
    await sleep(1200);
    const perf = await js(`new Promise(res => { const s = window.__szene; s.applyDaytime?.(${hour}); let n = 0; const t0 = performance.now();
      const f = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res({ tri: s.renderer.info.render.triangles, calls: s.renderer.info.render.calls, fps: Math.round(n / 1.5) }); };
      requestAnimationFrame(f); })`);
    await js(`window.__szene.applyDaytime?.(${hour}); true`);
    await sleep(150);
    const shot = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
    console.log(`${file}  Dreiecke ${perf.tri}  Aufrufe ${perf.calls}  ${perf.fps} Bilder/s (unsichtbarer Browser, nicht aussagekräftig fürs Tablet)`);
  }
  const errors = await js(`(window.__shotErrors || []).join('\\n')`);
  if (errors) console.log('Fehler im Spiel:\n' + errors);
} finally {
  ws.close();
  cleanup();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
process.exit(0);
