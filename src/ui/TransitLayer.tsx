import { memo } from 'react';
import { geoOf } from '../game';
import type { CityGeo, Edge, GameMap } from '../game';
import { streetNames } from './cityDecor';
import { bridgeRuns, SPAN } from './bridgeRuns';
import type { BridgeRun } from './bridgeRuns';
import { inkHex } from './inkStyle';
import { TRANSPORT_COLOR } from './theme';
import { at, curveOf, curvePath, pairKey, roadCurves, tramTracks } from './transitGeometry';
import type { Curve, P } from './transitGeometry';
import { ferryRoute } from './waterway';

const d = curvePath;
const poly = (pts: P[]) => 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L');

/** Teil der Kurve über dem Fluss (für Brücken) als Pfad, sonst null. */
function bridgePath(cv: Curve, geo: CityGeo): string | null {
  const pts: P[] = [];
  for (let i = 0; i <= 80; i++) {
    const p = at(cv, i / 80);
    if (geo.inRiver([p.x, p.y], 8)) pts.push(p);
  }
  if (pts.length < 2) return null;
  return poly(pts);
}

/** Vieleck aus Punkten (u längs, o quer) einer Brücke bei Bruchteil f, Seite s */
function bridgeShape(r: BridgeRun, f: number, s: number, uo: [number, number][]): string {
  const q = r.frame(f);
  return uo.map(([u, o]) => `${(q.x + q.tx * u + q.nx * o * s).toFixed(1)},${(q.y + q.ty * u + q.ny * o * s).toFixed(1)}`).join(' ');
}

/**
 * Strompfeiler (spitze Wellenbrecher, ragen unter der Brücke hervor) und Pfeileraufsätze auf der
 * Brüstung wie in der Modellstadt (bridges3d.ts, gleiche Pfeilerteilung).
 */
function bridgePiers(map: GameMap): { cut: string[]; caps: string[] } {
  const cut: string[] = [];
  const caps: string[] = [];
  for (const r of bridgeRuns(map)) {
    const n = Math.max(2, Math.round(r.len / SPAN));
    for (let k = 0; k <= n; k++) {
      for (const s of [-1, 1]) {
        if (k > 0 && k < n) cut.push(bridgeShape(r, k / n, s, [[-1.7, 8], [1.7, 8], [1.7, 11.2], [0, 14], [-1.7, 11.2]]));
        const u0 = k === 0 ? 0.2 : -1.3, u1 = k === n ? -0.2 : 1.3;
        caps.push(bridgeShape(r, k / n, s, [[u0, 7.4], [u1, 7.4], [u1, 10.6], [u0, 10.6]]));
      }
    }
  }
  return { cut, caps };
}

/**
 * Verkehrsnetz über dem Stadtplan:
 * Rad = Straßen, Tram = orange Spur auf der Straße (mehrere Linien nebeneinander),
 * Metro = violette Untergrundlinie, Seilbahn = Seil mit Gondeln, Fähre = gestrichelt über das Wasser.
 */
/** Straßen in Tusche (passend zum umgefärbten Stadtbild); Linien bleiben farbig. */
const INK = {
  casing: inkHex('#a9a192', 0.15),
  road: inkHex('#fffdf7', 0.15),
  bridgeEdge: inkHex('#7d7466', 0.15),
  bridge: inkHex('#d9d2c2', 0.15),
  pier: inkHex('#a99d86', 0.15),
  cap: inkHex('#e6dcc6', 0.15),
  name: '#6b5536',
  lineEdge: '#f8f0db',
};

export const TransitLayer = memo(function TransitLayer({ map }: { map: GameMap }) {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const roads = roadCurves(map);
  const rad = [...roads.values()];
  const of = (t: Edge['transport']) => map.edges.filter((e) => e.transport === t).map((e) => ({ e, cv: curveOf(e, pos, map) }));
  const metro = of('metro');
  // Fähre: übers Wasser bis zu den Anlegern, von dort ein Fußweg zum Feld (Boote fahren nie über Land)
  const faehre = map.edges.filter((e) => e.transport === 'faehre').map((e) => ({ e, r: ferryRoute(map, e) }));
  const seilbahn = of('seilbahn');
  const geo = geoOf(map);
  const bridges = rad.map(({ cv }) => bridgePath(cv, geo)).filter((p): p is string => p !== null);
  const piers = bridgePiers(map);
  const key = (e: Edge) => `${e.a}-${e.b}-${e.transport}`;

  const trams = tramTracks(map, roads);

  const names = streetNames(map);

  return (
    <g className="transit" pointerEvents="none" strokeLinecap="round" strokeLinejoin="round" fill="none">
      {/* Straßen: Rand, Brücken, Fahrbahn */}
      {rad.map(({ e, cv }) => (
        <path key={`rc-${key(e)}`} d={d(cv)} stroke={INK.casing} strokeWidth={13.5} />
      ))}
      {piers.cut.map((pts, i) => (
        <g key={`bp-${i}`}>
          <polygon points={pts} fill="rgba(20,40,60,0.3)" stroke="none" transform="translate(1.5 2.2)" />
          <polygon points={pts} fill={INK.pier} stroke={INK.bridgeEdge} strokeWidth={0.8} />
        </g>
      ))}
      {bridges.map((p, i) => (
        <g key={`br-${i}`}>
          <path d={p} stroke="rgba(20,40,60,0.35)" strokeWidth={21} strokeLinecap="butt" transform="translate(2 3)" />
          <path d={p} stroke={INK.bridgeEdge} strokeWidth={20} strokeLinecap="butt" />
          <path d={p} stroke={INK.bridge} strokeWidth={16} strokeLinecap="butt" />
        </g>
      ))}
      {piers.caps.map((pts, i) => (
        <polygon key={`bc-${i}`} points={pts} fill={INK.cap} stroke={INK.bridgeEdge} strokeWidth={0.7} />
      ))}
      {rad.map(({ e, cv }) => (
        <path key={`r-${key(e)}`} d={d(cv)} stroke={INK.road} strokeWidth={10} />
      ))}

      {/* Straßennamen */}
      {names.map(([a, b, name]) => {
        const hit = roads.get(pairKey(a, b));
        if (!hit) return null;
        const m = at(hit.cv, 0.5);
        let angle = (Math.atan2(hit.cv.b.y - hit.cv.a.y, hit.cv.b.x - hit.cv.a.x) * 180) / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        return (
          <text
            key={name}
            x={m.x}
            y={m.y}
            fontSize={6}
            textAnchor="middle"
            dominantBaseline="central"
            fill={INK.name}
            stroke="none"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontStyle="italic"
            transform={`rotate(${angle.toFixed(1)} ${m.x.toFixed(1)} ${m.y.toFixed(1)})`}
          >
            {name}
          </text>
        );
      })}

      {/* Tram: Spuren auf der Straße */}
      {trams.map(({ e, pts }) => (
        <path key={`tc-${key(e)}`} d={poly(pts)} stroke={INK.lineEdge} strokeWidth={5.4} />
      ))}
      {trams.map(({ e, pts }) => (
        <path key={`t-${key(e)}`} d={poly(pts)} stroke={TRANSPORT_COLOR.tram} strokeWidth={3.2} />
      ))}

      {/* Metro: Untergrundlinie */}
      {metro.map(({ e, cv }) => (
        <path key={`mc-${key(e)}`} d={d(cv)} stroke={INK.lineEdge} strokeWidth={11} opacity={0.9} />
      ))}
      {metro.map(({ e, cv }) => (
        <path key={`m-${key(e)}`} d={d(cv)} stroke={TRANSPORT_COLOR.metro} strokeWidth={7} />
      ))}
      {metro.map(({ e, cv }) => (
        <path key={`md-${key(e)}`} d={d(cv)} stroke="#d9c2ff" strokeWidth={2} strokeDasharray="6 7" />
      ))}

      {/* Seilbahn: Tragseil mit Gondeln (über allem anderen Verkehr) */}
      {seilbahn.map(({ e, cv }) => (
        <path key={`sc-${key(e)}`} d={d(cv)} stroke={INK.lineEdge} strokeWidth={7} opacity={0.9} />
      ))}
      {seilbahn.map(({ e, cv }) => (
        <path key={`s-${key(e)}`} d={d(cv)} stroke={TRANSPORT_COLOR.seilbahn} strokeWidth={3.2} />
      ))}
      {seilbahn.map(({ e, cv }) => (
        <path key={`sd-${key(e)}`} d={d(cv)} stroke="#4a2a35" strokeWidth={1} strokeDasharray="3 4" opacity={0.6} />
      ))}
      {seilbahn.map(({ e, cv }) =>
        [0.3, 0.7].map((t) => {
          const p = at(cv, t);
          return (
            <g key={`sg-${key(e)}-${t}`} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}>
              <line y1={0} y2={5} stroke="#4a2a35" strokeWidth={1} />
              <rect x={-4.5} y={5} width={9} height={7} rx={2} fill={TRANSPORT_COLOR.seilbahn} stroke="#fff" strokeWidth={1.2} />
              <rect x={-2.8} y={6.6} width={5.6} height={2.4} rx={0.6} fill="#fdf3e0" />
            </g>
          );
        }),
      )}

      {/* Fähre */}
      {faehre.map(({ e, r }) => (
        <path
          key={`fw-${key(e)}`}
          d={`${poly(r.landA)} ${poly(r.landB)}`}
          stroke={TRANSPORT_COLOR.faehre}
          strokeWidth={1.6}
          strokeDasharray="2 4"
          strokeLinecap="round"
          opacity={0.75}
        />
      ))}
      {faehre.map(({ e, r }) => (
        <path key={`fc-${key(e)}`} d={poly(r.water)} stroke={INK.lineEdge} strokeWidth={5.5} strokeDasharray="9 7" opacity={0.8} />
      ))}
      {faehre.map(({ e, r }) => (
        <path key={`f-${key(e)}`} d={poly(r.water)} stroke={TRANSPORT_COLOR.faehre} strokeWidth={3.5} strokeDasharray="9 7" />
      ))}
    </g>
  );
});
