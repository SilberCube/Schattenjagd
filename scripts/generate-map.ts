// Erzeugt die Karte Nebelhafen und schreibt sie nach src/game/nebelhafen.data.ts.
// Aufruf: npm run map
import { writeFileSync } from 'node:fs';
import { generateNebelhafen } from '../src/game/generator.ts';

const t0 = performance.now();
const m = generateNebelhafen();
const count = (t: string) => m.edges.filter((e) => e.transport === t).length;

const json = (v: unknown) => JSON.stringify(v);
const src = `// AUTOMATISCH ERZEUGT mit \`npm run map\` (scripts/generate-map.ts) – nicht von Hand ändern.
import type { Edge, MapNode, TransitLine } from './types';

export const NODES: MapNode[] = ${json(m.nodes)};

export const EDGES: Edge[] = [
${m.edges.map((e) => '  ' + json(e)).join(',\n')},
];

export const LINES: TransitLine[] = ${json(m.lines)};

/** Feldnummern markanter Orte. */
export const ANCHORS: Record<string, number> = ${json(m.anchors)};

export const SCHATTEN_STARTS = ${json(m.schattenStarts)};
export const DETECTIVE_STARTS = ${json(m.detectiveStarts)};
`;
writeFileSync('src/game/nebelhafen.data.ts', src);
console.log(
  `Nebelhafen: ${m.nodes.length} Felder, Rad ${count('rad')}, Tram ${count('tram')}, Metro ${count('metro')}, Fähre ${count('faehre')}` +
    ` – ${(performance.now() - t0).toFixed(0)} ms`,
);
console.log('Linien:', m.lines.map((l) => `${l.name}(${l.stops.length})`).join(' '));
