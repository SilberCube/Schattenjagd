import { memo } from 'react';
import { UNKNOWN } from '../game';
import type { GameMap, GameState } from '../game';
import { CityLabels, CityLayer } from './CityLayer';
import { TRANSPORT_COLOR, playerColor } from './theme';
import { TransitLayer } from './TransitLayer';
import { useZoomPan } from './useZoomPan';

export type SchattenDisplay = 'hidden' | 'ghost' | 'visible';

interface BoardProps {
  map: GameMap;
  /** Bereits gefilterter Zustand (Detektiv-Sicht oder geheime Sicht). */
  view: GameState;
  schatten: SchattenDisplay;
  /** Runde, in der der Schatten zuletzt gesehen wurde (für den Geist). */
  ghostRound?: number | null;
  activeIndex: number | null;
  targets: number[];
  selected: number | null;
  route?: number[];
  onTap: (nodeId: number) => void;
}

export function Board({ map, view, schatten, ghostRound, activeIndex, targets, selected, route, onTap }: BoardProps) {
  const zp = useZoomPan(map.width, map.height);
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const targetSet = new Set(targets);
  const activeColor = activeIndex === null ? '#fff' : activeIndex === 0 ? '#ff2e4d' : playerColor(activeIndex);
  const stationTypes = (id: number) => new Set(map.adjacency[id].map((c) => c.transport));

  return (
    <div className="board">
      <svg
        ref={zp.svgRef}
        viewBox={zp.viewBox}
        role="img"
        aria-label={`Stadtplan ${map.name}`}
        {...zp.handlers}
      >
        <CityLayer map={map} />
        <TransitLayer map={map} />
        <CityLabels />

        {route && route.length > 1 && (
          <polyline
            points={route.map((id) => `${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ')}
            fill="none"
            stroke="#ff2e4d"
            strokeWidth={5}
            strokeDasharray="2 9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {map.nodes.map((n) => (
          <StationSign
            key={n.id}
            id={n.id}
            x={n.x}
            y={n.y}
            types={stationTypes(n.id)}
            target={targetSet.has(n.id)}
            selected={selected === n.id}
            activeColor={activeColor}
            darkText={activeIndex !== 0}
            onTap={onTap}
          />
        ))}

        {view.players.map((p, i) => {
          if (p.position === UNKNOWN) return null;
          if (i === 0 && schatten === 'hidden') return null;
          const node = pos.get(p.position)!;
          // Teilen sich Schatten und Detektiv ein Feld (Fang/Geist), Pins etwas auseinanderziehen.
          const shared =
            schatten !== 'hidden' &&
            view.players.some((o, j) => j !== i && (i === 0 || j === 0) && o.position === p.position);
          const n = shared ? { ...node, x: node.x + (i === 0 ? -16 : 16) } : node;
          const ghost = i === 0 && schatten === 'ghost';
          const active = activeIndex === i;
          // Position als CSS-Transform, damit Züge als Bewegung animiert werden.
          return (
            <g
              key={p.id}
              className={active ? 'piece active' : 'piece'}
              pointerEvents="none"
              style={{ transform: `translate(${n.x}px, ${n.y}px)` }}
            >
              <ellipse cx={0} cy={-1} rx={9} ry={4} fill="rgba(0,0,0,0.35)" />
              <g className="pin">
                <path
                  d="M 0 -18 l -13 -22 a 15 15 0 1 1 26 0 z"
                  fill={ghost ? 'rgba(255, 46, 77, 0.3)' : playerColor(i)}
                  stroke={i === 0 ? '#ff2e4d' : '#14161c'}
                  strokeWidth={active ? 4 : 2.5}
                  strokeDasharray={ghost ? '5 4' : undefined}
                />
                <text
                  x={0}
                  y={-41}
                textAnchor="middle"
                fontSize={15}
                fontWeight={800}
                fill={i === 0 ? '#fff' : '#14161c'}
              >
                  {i === 0 ? (ghost ? '?' : 'S') : i}
                </text>
                {ghost && ghostRound != null && (
                  <text x={20} y={-55} fontSize={13} fontWeight={700} fill="#ff2e4d">
                    R{ghostRound}
                  </text>
                )}
              </g>
            </g>
          );
        })}
      </svg>
      <div className="zoom-controls">
        <button onClick={() => zp.zoomBy(1 / 1.4)} aria-label="Hineinzoomen">＋</button>
        <button onClick={() => zp.zoomBy(1.4)} aria-label="Herauszoomen">－</button>
        {zp.zoomed && <button onClick={zp.reset} aria-label="Ganze Karte">⤢</button>}
      </div>
    </div>
  );
}

interface SignProps {
  id: number;
  x: number;
  y: number;
  types: Set<string>;
  target: boolean;
  selected: boolean;
  activeColor: string;
  darkText: boolean;
  onTap: (id: number) => void;
}

/** Band unten im Schild; rundet nur die äußeren Ecken ab. */
function bandPath(x0: number, x1: number, yTop: number, yBot: number, r: number, roundL: boolean, roundR: boolean): string {
  let p = `M${x0} ${yTop} H${x1}`;
  p += roundR ? ` V${yBot - r} Q${x1} ${yBot} ${x1 - r} ${yBot}` : ` V${yBot}`;
  p += roundL ? ` H${x0 + r} Q${x0} ${yBot} ${x0} ${yBot - r}` : ` H${x0}`;
  return p + ' Z';
}

/**
 * Haltestellenschild: emailliertes Nummernschild. Unten farbige Bänder für Tram/Metro,
 * oben Plaketten für Metro (M) und Fähre (Anker).
 */
export const StationSign = memo(function StationSign({ id, x, y, types, target, selected, activeColor, darkText, onTap }: SignProps) {
  const tram = types.has('tram');
  const metro = types.has('metro');
  const ferry = types.has('faehre');
  const digits = String(id).length;
  const w = digits === 1 ? 22 : digits === 2 ? 27 : 33;
  const band = tram || metro ? 6 : 0;
  const h = 19 + band;
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -h / 2;
  const y1 = h / 2;
  const r = 4.5;
  const plate = selected ? activeColor : '#fffaf0';
  return (
    <g className={target ? 'node target' : 'node'} transform={`translate(${x} ${y})`} onClick={() => onTap(id)}>
      <rect x={x0 - 10} y={y0 - 10} width={w + 20} height={h + 20} fill="transparent" />
      {target && (
        <>
          <rect x={x0 - 6} y={y0 - 6} width={w + 12} height={h + 12} rx={9} fill="none" stroke="#14161c" strokeWidth={selected ? 9 : 6.5} opacity={0.5} />
          <rect className="pulse" x={x0 - 6} y={y0 - 6} width={w + 12} height={h + 12} rx={9} fill="none" stroke={activeColor} strokeWidth={selected ? 6 : 3.6} />
        </>
      )}
      {/* Schatten und Materialstärke */}
      <rect x={x0 + 1.8} y={y0 + 3.6} width={w} height={h} rx={r} fill="rgba(20,20,10,0.32)" />
      <rect x={x0} y={y0 + 2.4} width={w} height={h} rx={r} fill="#5f574b" />
      <rect x={x0} y={y0} width={w} height={h} rx={r} fill={plate} />
      {band > 0 && tram && (
        <path d={bandPath(x0, metro ? 0 : x1, y1 - band, y1, r, true, !metro)} fill={TRANSPORT_COLOR.tram} />
      )}
      {band > 0 && metro && (
        <path d={bandPath(tram ? 0 : x0, x1, y1 - band, y1, r, !tram, true)} fill={TRANSPORT_COLOR.metro} />
      )}
      <rect x={x0} y={y0} width={w} height={h} rx={r} fill="none" stroke="#2d2a26" strokeWidth={1.6} />
      <rect x={x0 + 2} y={y0 + 2} width={w - 4} height={h - 4 - band} rx={2.5} fill="none" stroke="#2d2a26" strokeWidth={0.6} opacity={0.35} />
      <text
        x={0}
        y={y0 + 14}
        textAnchor="middle"
        fontSize={13.5}
        fontWeight={800}
        fill={selected && !darkText ? '#fff' : '#1d1b18'}
        fontFamily="'Trebuchet MS', 'Segoe UI', sans-serif"
      >
        {id}
      </text>
      {metro && (
        <g transform={`translate(${x1 - 1} ${y0 + 1})`}>
          <circle r={7.2} fill={TRANSPORT_COLOR.metro} stroke="#fff" strokeWidth={1.6} />
          <text y={3} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#fff" fontFamily="'Trebuchet MS', sans-serif">
            M
          </text>
        </g>
      )}
      {ferry && (
        <g transform={`translate(${x0 + 1} ${y0 + 1})`}>
          <circle r={6.8} fill={TRANSPORT_COLOR.faehre} stroke="#fff" strokeWidth={1.5} />
          <path d="M0 -3.4 V3.2 M-3 0.6 Q0 4.6 3 0.6 M-2 -1.4 H2" stroke="#fff" strokeWidth={1.2} fill="none" strokeLinecap="round" />
          <circle cy={-3.8} r={1} fill="none" stroke="#fff" strokeWidth={0.9} />
        </g>
      )}
    </g>
  );
});
