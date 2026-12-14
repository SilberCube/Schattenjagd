import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { parseMapData, serializeMapData } from './src/game/mapData.ts';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/**
 * Erzeugt beim Build einen Service Worker, der alle Dateien der App vorab speichert –
 * danach läuft das Spiel komplett offline. Die Cache-Version ändert sich mit jedem Build-Inhalt.
 */
function serviceWorker(): Plugin {
  return {
    name: 'schattenjagd-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle);
      const pub = listFiles('public').map((p) => relative('public', p).replaceAll('\\', '/'));
      const files = ['./', ...[...built, ...pub].filter((f) => !f.endsWith('.map')).map((f) => `./${f}`)];
      const hash = createHash('sha256');
      // Fassung des Service Workers selbst (bei Änderungen am Code unten erhöhen → neuer Speicher)
      hash.update('sw-2');
      for (const f of built.sort()) {
        const item = bundle[f];
        hash.update(f);
        hash.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source));
      }
      const version = hash.digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `// Automatisch erzeugt (vite.config.ts)
const CACHE = 'schattenjagd-${version}';
const FILES = ${JSON.stringify(files)};

// Direkt nach einem Deploy liefert Cloudflare für kurze Zeit noch teils alte Dateien aus (alte
// Startseite, oder eine HTML-Seite statt einer neuen CSS-/JS-Datei). So etwas darf nicht in den
// Speicher – sonst bleibt die Seite leer, bis zum nächsten Deploy. Dann lieber die Installation
// abbrechen: die bisherige Fassung bleibt aktiv, beim nächsten Aufruf wird es erneut versucht.
async function install() {
  const cache = await caches.open(CACHE);
  try {
    for (const f of FILES) {
      const res = await fetch(f, { cache: 'reload' });
      if (!res.ok) throw new Error('fehlt: ' + f);
      const type = res.headers.get('content-type') || '';
      if (f === './') {
        const html = await res.clone().text();
        for (const m of html.matchAll(/(?:src|href)="(\\.\\/assets\\/[^"]+)"/g)) {
          if (!FILES.includes(m[1])) throw new Error('alte Startseite: ' + m[1]);
        }
      } else if (type.includes('text/html')) {
        throw new Error('HTML statt Datei: ' + f);
      }
      await cache.put(f, res);
    }
  } catch (err) {
    await caches.delete(CACHE);
    throw err;
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(install().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('schattenjagd-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Zuerst aus dem Speicher (offline, schnell), sonst Netz.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('./').then((r) => r || fetch(req));
      return fetch(req);
    }),
  );
});
`,
      });
    },
  };
}

/**
 * Packt die Blender-Modelle in dist/models mit gzip (Cloudflare liefert .glb unkomprimiert aus:
 * 3,5 MB statt gut 0,6 MB). Der Dateiname bleibt gleich; src/ui/modelFetch.ts erkennt den
 * gepackten Inhalt und entpackt ihn im Browser. public/models bleibt die Blender-Ausgabe.
 */
function modelGzip(): Plugin {
  return {
    name: 'schattenjagd-modelle-packen',
    apply: 'build',
    writeBundle(options) {
      const dir = join(options.dir ?? 'dist', 'models');
      let before = 0;
      let after = 0;
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.glb'))) {
        const p = join(dir, f);
        const raw = readFileSync(p);
        if (raw[0] === 0x1f && raw[1] === 0x8b) continue;
        const packed = gzipSync(raw, { level: 9 });
        writeFileSync(p, packed);
        before += raw.length;
        after += packed.length;
      }
      if (before) console.log(`Modelle gepackt: ${(before / 1e6).toFixed(2)} MB → ${(after / 1e6).toFixed(2)} MB`);
    },
  };
}

/**
 * Nur im Entwicklungsserver: der Karten-Editor kann die Karte direkt ins Projekt schreiben
 * (src/game/nebelhafen.data.ts). Nur vom eigenen Rechner aus, nicht aus dem WLAN.
 */
function mapEditorSave(): Plugin {
  return {
    name: 'schattenjagd-karten-editor',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__editor/karte-speichern', (req, res) => {
        const remote = req.socket.remoteAddress ?? '';
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) {
          res.statusCode = 403;
          return res.end('Speichern ins Projekt geht nur am PC selbst (localhost). Bitte exportieren.');
        }
        if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) {
          res.statusCode = 405;
          return res.end('Nur POST mit JSON');
        }
        let body = '';
        req.on('data', (c) => {
          body += c;
          if (body.length > 2_000_000) req.destroy();
        });
        req.on('end', () => {
          try {
            const data = parseMapData(JSON.parse(body));
            writeFileSync('src/game/nebelhafen.data.ts', serializeMapData(data, true));
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end((e as Error).message);
          }
        });
      });
    },
  };
}

export default defineConfig({
  // Relative Pfade: läuft auch in einem Unterordner (z. B. GitHub Pages).
  base: './',
  plugins: [react(), serviceWorker(), modelGzip(), mapEditorSave()],
  // Online-Modus im Entwicklungsserver: Anfragen an den lokalen Cloudflare-Server (npm run server)
  server: { proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
} as never);
