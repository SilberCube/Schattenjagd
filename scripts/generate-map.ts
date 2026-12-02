// Erzeugt die Karten aller Städte und schreibt sie nach src/game/<stadt>.data.ts.
// Aufruf: npm run map                (alle Städte; bricht ab, wenn eine Karte im Editor bearbeitet wurde)
//         npm run map -- felsenburg  (nur eine Stadt)
//         npm run map -- --force     (überschreibt auch bearbeitete Karten)
import { readFileSync, writeFileSync } from 'node:fs';
import { CITY_SPECS, generateCity } from '../src/game/generator.ts';
import { serializeMapData } from '../src/game/mapData.ts';

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ids = (Object.keys(CITY_SPECS) as (keyof typeof CITY_SPECS)[]).filter((id) => !only.length || only.includes(id));

for (const id of ids) {
  const spec = CITY_SPECS[id];
  const file = `src/game/${id}.data.ts`;
  let current = '';
  try {
    current = readFileSync(file, 'utf8');
  } catch {
    // Datei gibt es noch nicht
  }
  if (/export const EDITED = true/.test(current) && !process.argv.includes('--force')) {
    console.error(`${spec.geo.name} wurde mit dem Karten-Editor bearbeitet. Überschreiben mit: npm run map -- --force`);
    process.exit(1);
  }
  const t0 = performance.now();
  const m = generateCity(spec);
  const count = (t: string) => m.edges.filter((e) => e.transport === t).length;
  writeFileSync(file, serializeMapData(m, false));
  console.log(
    `${spec.geo.name}: ${m.nodes.length} Felder, Rad ${count('rad')}, Tram ${count('tram')}, Metro ${count('metro')}, ` +
      `Seilbahn ${count('seilbahn')}, Fähre ${count('faehre')} – ${(performance.now() - t0).toFixed(0)} ms`,
  );
  console.log('  Linien:', m.lines.map((l) => `${l.name}(${l.stops.length})`).join(' '));
}
