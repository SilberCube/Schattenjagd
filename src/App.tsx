import { NEBELHAFEN as map } from './game';
import type { Transport } from './game';

const COLORS: Record<Transport, string> = {
  rad: 'var(--rad)',
  tram: 'var(--tram)',
  metro: 'var(--metro)',
  faehre: 'var(--faehre)',
};
const WIDTH: Record<Transport, number> = { rad: 3, tram: 5, metro: 7, faehre: 3 };
const ORDER: Transport[] = ['metro', 'tram', 'rad', 'faehre'];

/** Vorläufige Kartenansicht (Phase 0/1) – zum Prüfen des Stadtplans. */
export function App() {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const stationTypes = (id: number) => new Set(map.adjacency[id].map((c) => c.transport));

  return (
    <div className="app">
      <header>
        <h1>SCHATTENJAGD · {map.name}</h1>
        <div className="legend">
          <span><i className="swatch" style={{ background: COLORS.rad }} /> Rad</span>
          <span><i className="swatch" style={{ background: COLORS.tram }} /> Tram</span>
          <span><i className="swatch" style={{ background: COLORS.metro }} /> Metro</span>
          <span><i className="swatch" style={{ background: COLORS.faehre }} /> Fähre (nur Schatten)</span>
        </div>
      </header>
      <div className="board">
        <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="Stadtplan Nebelhafen">
          <polyline
            points={map.river.map(([x, y]) => `${x},${y}`).join(' ')}
            fill="none"
            stroke="var(--water)"
            strokeWidth={46}
            strokeLinecap="round"
          />
          {ORDER.flatMap((t) =>
            map.edges
              .filter((e) => e.transport === t)
              .map((e) => {
                const a = pos.get(e.a)!;
                const b = pos.get(e.b)!;
                return (
                  <line
                    key={`${e.a}-${e.b}-${t}`}
                    x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke={COLORS[t]}
                    strokeWidth={WIDTH[t]}
                    strokeDasharray={t === 'faehre' ? '10 8' : undefined}
                    strokeLinecap="round"
                    opacity={t === 'rad' ? 0.75 : 0.9}
                  />
                );
              }),
          )}
          {map.nodes.map((n) => {
            const types = stationTypes(n.id);
            const r = types.has('metro') ? 20 : types.has('tram') ? 17 : 15;
            return (
              <g key={n.id}>
                {types.has('metro') && <circle cx={n.x} cy={n.y} r={r + 5} fill="none" stroke={COLORS.metro} strokeWidth={3} />}
                <circle
                  cx={n.x} cy={n.y} r={r}
                  fill="#f4f1ea"
                  stroke={types.has('tram') ? COLORS.tram : '#555'}
                  strokeWidth={types.has('tram') ? 4 : 2}
                />
                <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill="#14161c">
                  {n.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
