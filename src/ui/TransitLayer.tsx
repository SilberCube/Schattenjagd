import { memo } from 'react';
import { riverCenterY, riverHalfWidth } from '../game';
import type { Edge, GameMap, MapNode } from '../game';
import { STREET_NAMES } from './nebelhafenDecor';
import { TRANSPORT_COLOR } from './theme';

type P = { x: number; y: number };

/** Leichte, aber feste Krümmung je Kante, damit Straßen organisch wirken. */
function bendFactor(e: Edge): number {
  if (e.transport === 'metro' || e.transport === 'faehre') return 0;
  const h = (e.a * 73 + e.b * 151 + (e.transport === 'tram' ? 29 : 0)) % 7;
  return (h - 3) * 0.028; // -0.084 … +0.084
}

interface Curve {
  a: P;
  c: P;
  b: P;
}

function curveOf(e: Edge, pos: Map<number, MapNode>): Curve {
  const a = pos.get(e.a)!;
  const b = pos.get(e.b)!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const k = bendFactor(e) * len;
  return { a, b, c: { x: (a.x + b.x) / 2 - (dy / len) * k, y: (a.y + b.y) / 2 + (dx / len) * k } };
}

const at = ({ a, c, b }: Curve, t: number): P => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
});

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
  const of = (t: Edge['transport']) => map.edges.filter((e) => e.transport === t).map((e) => ({ e, cv: curveOf(e, pos) }));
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
