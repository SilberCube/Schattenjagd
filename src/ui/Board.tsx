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

        {map.nodes.map((n) => {
          const types = stationTypes(n.id);
          const r = types.has('metro') ? 20 : types.has('tram') ? 17 : 15;
          const isTarget = targetSet.has(n.id);
          const isSelected = selected === n.id;
          return (
            <g
              key={n.id}
              className={isTarget ? 'node target' : 'node'}
              onClick={() => onTap(n.id)}
            >
              <circle cx={n.x} cy={n.y} r={30} fill="transparent" />
              {isTarget && (
                <circle cx={n.x} cy={n.y} r={r + 9} fill="none" stroke="#14161c" strokeWidth={isSelected ? 10 : 7} opacity={0.55} />
              )}
              {isTarget && (
                <circle
                  className="pulse"
                  cx={n.x}
                  cy={n.y}
                  r={r + 9}
                  fill="none"
                  stroke={activeColor}
                  strokeWidth={isSelected ? 7 : 4}
                />
              )}
              <circle cx={n.x + 1.8} cy={n.y + 2.6} r={types.has('metro') ? r + 6 : r + 1} fill="rgba(20,20,10,0.3)" />
              {types.has('metro') && (
                <circle cx={n.x} cy={n.y} r={r + 5} fill="#fff" stroke={TRANSPORT_COLOR.metro} strokeWidth={3.5} />
              )}
              <circle
                cx={n.x}
                cy={n.y}
                r={r}
                fill={isSelected ? activeColor : '#f4f1ea'}
                stroke={types.has('tram') ? TRANSPORT_COLOR.tram : '#555'}
                strokeWidth={types.has('tram') ? 4 : 2}
              />
              <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill="#14161c">
                {n.id}
              </text>
            </g>
          );
        })}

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
