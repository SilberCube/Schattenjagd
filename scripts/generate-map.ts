// Erzeugt die Karte Nebelhafen und schreibt sie nach src/game/nebelhafen.data.ts.
// Aufruf: npm run map            (bricht ab, wenn die Karte im Editor bearbeitet wurde)
//         npm run map -- --force (überschreibt auch bearbeitete Karten)
import { readFileSync, writeFileSync } from 'node:fs';
import { generateNebelhafen } from '../src/game/generator.ts';
import { serializeMapData } from '../src/game/mapData.ts';

const FILE = 'src/game/nebelhafen.data.ts';
let current = '';
try {
  current = readFileSync(FILE, 'utf8');
} catch {
  // Datei gibt es noch nicht
}
if (/export const EDITED = true/.test(current) && !process.argv.includes('--force')) {
  console.error('Die Karte wurde mit dem Karten-Editor bearbeitet. Überschreiben mit: npm run map -- --force');
  process.exit(1);
}

const t0 = performance.now();
const m = generateNebelhafen();
const count = (t: string) => m.edges.filter((e) => e.transport === t).length;
writeFileSync(FILE, serializeMapData(m, false));
console.log(
  `Nebelhafen: ${m.nodes.length} Felder, Rad ${count('rad')}, Tram ${count('tram')}, Metro ${count('metro')}, Fähre ${count('faehre')}` +
    ` – ${(performance.now() - t0).toFixed(0)} ms`,
);
console.log('Linien:', m.lines.map((l) => `${l.name}(${l.stops.length})`).join(' '));
