import { memo } from 'react';
import { riverCenterY, riverHalfWidth } from '../game';
import type { Edge, GameMap } from '../game';
import { STREET_NAMES } from './nebelhafenDecor';
import { TRANSPORT_COLOR } from './theme';
import { at, curveOf } from './transitGeometry';
import type { Curve, P } from './transitGeometry';

const d = ({ a, c, b }: Curve) => `M${a.x} ${a.y} Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x} ${b.y}`;

/** Teil der Kurve über dem Fluss (für Brücken) als Pfad, sonst null. */
function bridgePath(cv: Curve): string | null {
  const pts: P[] = [];
  for (let i = 0; i <= 80; i++) {
    const p = at(cv, i / 80);
    if (Math.abs(p.y - riverCenterY(p.x)) < riverHalfWidth(p.x) + 8) pts.push(p);
  }
  if (pts.length < 2) return null;
  return 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L');
}

/**
 * Verkehrsnetz über dem Stadtplan:
 * Rad = Hauptstraßen, Tram/Metro = farbige Linien mit Rand, Fähre = gestrichelt über das Wasser.
 */
export const TransitLayer = memo(function TransitLayer({ map }: { map: GameMap }) {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const of = (t: Edge['transport']) => map.edges.filter((e) => e.transport === t).map((e) => ({ e, cv: curveOf(e, pos, map) }));
  const rad = of('rad');
  const tram = of('tram');
  const metro = of('metro');
  const faehre = of('faehre');
  const bridges = [...rad, ...tram].map(({ cv }) => bridgePath(cv)).filter((p): p is string => p !== null);
  const key = (e: Edge) => `${e.a}-${e.b}-${e.transport}`;

  return (
    <g className="transit" pointerEvents="none" strokeLinecap="round" fill="none">
      {/* Straßen: Rand, Brücken, Fahrbahn */}
      {rad.map(({ e, cv }) => (
        <path key={`rc-${key(e)}`} d={d(cv)} stroke="#b4ad9f" strokeWidth={13.5} />
      ))}
      {bridges.map((p, i) => (
        <g key={`br-${i}`}>
          <path d={p} stroke="rgba(20,40,60,0.35)" strokeWidth={20} strokeLinecap="butt" transform="translate(2 3)" />
          <path d={p} stroke="#7d7466" strokeWidth={19} strokeLinecap="butt" />
          <path d={p} stroke="#d9d2c2" strokeWidth={15} strokeLinecap="butt" />
        </g>
      ))}
      {rad.map(({ e, cv }) => (
        <path key={`r-${key(e)}`} d={d(cv)} stroke="#ffffff" strokeWidth={10} />
      ))}

      {/* Straßennamen */}
      {STREET_NAMES.map(([a, b, name]) => {
        const hit = rad.find(({ e }) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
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
            fontSize={6.4}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#8a8170"
            stroke="none"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontStyle="italic"
            transform={`rotate(${angle.toFixed(1)} ${m.x.toFixed(1)} ${m.y.toFixed(1)})`}
          >
            {name}
          </text>
        );
      })}

      {/* Tram */}
      {tram.map(({ e, cv }) => (
        <path key={`tc-${key(e)}`} d={d(cv)} stroke="#fff" strokeWidth={9} />
      ))}
      {tram.map(({ e, cv }) => (
        <path key={`t-${key(e)}`} d={d(cv)} stroke={TRANSPORT_COLOR.tram} strokeWidth={5} />
      ))}

      {/* Metro */}
      {metro.map(({ e, cv }) => (
        <path key={`mc-${key(e)}`} d={d(cv)} stroke="#fff" strokeWidth={12} />
      ))}
      {metro.map(({ e, cv }) => (
        <path key={`m-${key(e)}`} d={d(cv)} stroke={TRANSPORT_COLOR.metro} strokeWidth={7} />
      ))}

      {/* Fähre */}
      {faehre.map(({ e, cv }) => (
        <path key={`fc-${key(e)}`} d={d(cv)} stroke="#ffffff" strokeWidth={5.5} strokeDasharray="9 7" opacity={0.8} />
      ))}
      {faehre.map(({ e, cv }) => (
        <path key={`f-${key(e)}`} d={d(cv)} stroke={TRANSPORT_COLOR.faehre} strokeWidth={3.5} strokeDasharray="9 7" />
      ))}
    </g>
  );
});
