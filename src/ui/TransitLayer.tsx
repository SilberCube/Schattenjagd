import { memo } from 'react';
import { riverCenterY, riverHalfWidth } from '../game';
import type { Edge, GameMap, MapNode } from '../game';
import { STREET_NAMES } from './nebelhafenDecor';
import { TRANSPORT_COLOR } from './theme';

type P = { x: number; y: number };

/** Teilstück einer Kante, das über dem Fluss liegt (für Brücken), sonst null. */
function riverCrossing(a: P, b: P): [P, P] | null {
  let tMin = Infinity;
  let tMax = -Infinity;
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (Math.abs(y - riverCenterY(x)) < riverHalfWidth(x) + 7) {
      tMin = Math.min(tMin, t);
      tMax = Math.max(tMax, t);
    }
  }
  if (tMin === Infinity) return null;
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return [at(tMin), at(tMax)];
}

const seg = (e: Edge, pos: Map<number, MapNode>) => {
  const a = pos.get(e.a)!;
  const b = pos.get(e.b)!;
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
};

/**
 * Verkehrsnetz über dem Stadtplan:
 * Rad = Hauptstraßen (weiß mit grüner Mittellinie), Tram/Metro = farbige Linien mit Rand,
 * Fähre = gestrichelte Route über das Wasser. Brücken dort, wo Straßen/Trams den Fluss queren.
 */
export const TransitLayer = memo(function TransitLayer({ map }: { map: GameMap }) {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const of = (t: Edge['transport']) => map.edges.filter((e) => e.transport === t);
  const rad = of('rad');
  const tram = of('tram');
  const metro = of('metro');
  const faehre = of('faehre');

  const bridges = [...rad, ...tram]
    .map((e) => riverCrossing(pos.get(e.a)!, pos.get(e.b)!))
    .filter((c): c is [P, P] => c !== null);

  return (
    <g className="transit" pointerEvents="none" strokeLinecap="round">
      {/* Straßen-Rand */}
      {rad.map((e) => (
        <line key={`rc-${e.a}-${e.b}`} {...seg(e, pos)} stroke="#c4b48b" strokeWidth={13} />
      ))}
      {/* Brücken */}
      {bridges.map(([p, q], i) => (
        <g key={`br-${i}`}>
          <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#6f6553" strokeWidth={19} strokeLinecap="butt" />
          <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#e9e2cf" strokeWidth={14} strokeLinecap="butt" />
        </g>
      ))}
      {/* Straßen */}
      {rad.map((e) => (
        <line key={`r-${e.a}-${e.b}`} {...seg(e, pos)} stroke="#fffdf4" strokeWidth={9} />
      ))}

      {/* Straßennamen */}
      {STREET_NAMES.map(([a, b, name]) => {
        const p = pos.get(a);
        const q = pos.get(b);
        if (!p || !q) return null;
        let angle = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        const mx = (p.x + q.x) / 2;
        const my = (p.y + q.y) / 2;
        return (
          <text
            key={name}
            x={mx}
            y={my}
            fontSize={6.2}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#8b7a58"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontStyle="italic"
            transform={`rotate(${angle.toFixed(1)} ${mx} ${my})`}
          >
            {name}
          </text>
        );
      })}

      {/* Tram */}
      {tram.map((e) => (
        <line key={`tc-${e.a}-${e.b}`} {...seg(e, pos)} stroke="#fff" strokeWidth={9} opacity={0.9} />
      ))}
      {tram.map((e) => (
        <line key={`t-${e.a}-${e.b}`} {...seg(e, pos)} stroke={TRANSPORT_COLOR.tram} strokeWidth={5} />
      ))}

      {/* Metro */}
      {metro.map((e) => (
        <line key={`mc-${e.a}-${e.b}`} {...seg(e, pos)} stroke="#fff" strokeWidth={12} opacity={0.9} />
      ))}
      {metro.map((e) => (
        <line key={`m-${e.a}-${e.b}`} {...seg(e, pos)} stroke={TRANSPORT_COLOR.metro} strokeWidth={7} />
      ))}

      {/* Fähre */}
      {faehre.map((e) => (
        <line
          key={`f-${e.a}-${e.b}`}
          {...seg(e, pos)}
          stroke={TRANSPORT_COLOR.faehre}
          strokeWidth={3.5}
          strokeDasharray="9 7"
        />
      ))}
    </g>
  );
});
