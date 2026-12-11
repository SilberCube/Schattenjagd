import type { GameMap } from '../game';
import type { MapChoice } from './setupPrefs';

/** Foto der Modellstadt (eingebaute Karten) bzw. gezeichneter Plan (eigene Karte). */
export function MapPhoto({ choice, className }: { choice: { id: MapChoice; map: GameMap; name: string }; className?: string }) {
  if (choice.id !== 'eigene')
    return <img className={`map-photo ${className ?? ''}`} src={`${import.meta.env.BASE_URL}previews/${choice.id}.jpg`} alt={`Modellstadt ${choice.name}`} draggable={false} />;
  const { nodes, edges } = choice.map;
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const x0 = Math.min(...xs) - 30;
  const y0 = Math.min(...ys) - 30;
  const w = Math.max(...xs) - x0 + 30;
  const h = Math.max(...ys) - y0 + 30;
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const order: Record<string, number> = { rad: 0, tram: 1, faehre: 2, seilbahn: 3, metro: 4 };
  return (
    <svg className={`map-photo sketch ${className ?? ''}`} viewBox={`${x0} ${y0} ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-label="Plan der eigenen Karte">
      <rect x={x0} y={y0} width={w} height={h} fill="#efe3c6" />
      {[...edges]
        .sort((a, b) => order[a.transport] - order[b.transport])
        .map((e, i) => {
          const a = pos.get(e.a)!;
          const b = pos.get(e.b)!;
          const col = e.transport === 'rad' ? '#8b7a5e' : `var(--${e.transport})`;
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth={e.transport === 'rad' ? 5 : 8} strokeLinecap="round" />;
        })}
      {nodes.map((n) => (
        <circle key={n.id} cx={n.x} cy={n.y} r={9} fill="#fffaf0" stroke="#2a2018" strokeWidth={3} />
      ))}
    </svg>
  );
}
