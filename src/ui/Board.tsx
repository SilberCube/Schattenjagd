import { memo, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { fullscreenAvailable, toggleFullscreen, useComfortSettings, useFullscreen } from './comfort';
import { UNKNOWN, activeBlocks, recentDetectiveMoves } from '../game';
import type { GameMap, GameState, RecentMove } from '../game';
import { CityLabels, CityLayer } from './CityLayer';
import { skyAt } from './daytime';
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
  /** Wege für die Rekonstruktion – kräftig, mit Rand und Haltepunkten */
  trails?: TrailLine[];
  /** Letzte Züge der Detektive als blasse Spur zeigen (laufendes Spiel) */
  recent?: boolean;
  /** Stadtplan abdunkeln, damit die Wege hervortreten */
  dim?: boolean;
  /** Uhrzeit auf der Karte (0–24): färbt den Stadtplan nach der Tageszeit */
  hour?: number;
  /** Zu Beginn eines Zuges auf die Figur am Zug schwenken (abschaltbar in der Seitenleiste) */
  follow?: boolean;
  /** Zusätzliche Bedienelemente über der Karte (z. B. Rekonstruktions-Leiste) */
  children?: React.ReactNode;
  onTap: (nodeId: number) => void;
}

export interface TrailLine {
  color: string;
  points: number[];
  /** Weg des Schattens: heller Rand statt dunklem */
  schatten?: boolean;
  /** Letztes Stück wird gerade gefahren und zeichnet sich neu */
  fresh?: boolean;
}

export function Board({ map, view, schatten, ghostRound, activeIndex, targets, selected, route, trails, recent, dim, hour, follow, children, onTap }: BoardProps) {
  // Oben 50 Einheiten Luft: Figuren auf Feldern am oberen Kartenrand ragen sonst aus dem Bild
  const zp = useZoomPan(map.width, map.height, 50);
  const names = view.players.map((p) => p.name);
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const targetSet = new Set(targets);
  const activeColor = activeIndex === null ? '#fff' : activeIndex === 0 ? '#ff2e4d' : playerColor(activeIndex, names);
  const stationTypes = (id: number) => new Set(map.adjacency[id].map((c) => c.transport));
  const fullscreen = useFullscreen();
  const [canFullscreen] = useState(fullscreenAvailable);
  const comfort = useComfortSettings();

  // Zu Beginn jedes eigenen Zuges auf die Figur am Zug und ihre Ziele schwenken – einmal je Zug,
  // danach darf man frei verschieben und herauszoomen.
  const activePos = activeIndex === null ? UNKNOWN : view.players[activeIndex]?.position ?? UNKNOWN;
  const hasTargets = targets.length > 0;
  const focusKey = `${view.round}:${view.turn}:${view.double}:${hasTargets}`;
  const lastFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!follow || !comfort.follow || !hasTargets || activePos === UNKNOWN) return;
    if (lastFocus.current === focusKey) return;
    lastFocus.current = focusKey;
    const here = pos.get(activePos);
    if (!here) return;
    const points = [here, ...targets.map((t) => pos.get(t)).filter((p) => p !== undefined)];
    zp.focusOn(points);
  }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="board">
      <svg
        ref={zp.svgRef}
        viewBox={zp.viewBox}
        role="img"
        aria-label={`Stadtplan ${map.name}`}
        {...zp.handlers}
      >
        <defs>
          <filter id="piece-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
        </defs>
        <CityLayer map={map} />
        <TransitLayer map={map} />
        {hour !== undefined && <NightLayer map={map} hour={hour} />}
        <CityLabels map={map} />

        {dim && <rect className="board-dim" x={-map.width} y={-map.height} width={map.width * 3} height={map.height * 3} />}
        {trails?.map((t, i) => <Trail key={i} line={t} pos={pos} />)}
        {recent && recentDetectiveMoves(view).map((m) => (
          <RecentTrail key={m.player} move={m} path={movePath(map, m)} color={playerColor(m.player, names)} pos={pos} />
        ))}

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

        {/* Straßensperren der Einsatzleitung: rot-weißes Absperrband um das Feld */}
        {activeBlocks(view).map((id) => {
          const n = pos.get(id);
          return (
            n && (
              <g key={`sperre-${id}`} className="roadblock" transform={`translate(${n.x} ${n.y})`} pointerEvents="none">
                <circle r={27} fill="#c0262f22" stroke="#fff" strokeWidth={8} />
                <circle r={27} fill="none" stroke="#c0262f" strokeWidth={8} strokeDasharray="8 8" />
              </g>
            )
          );
        })}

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
          const n = shared ? { ...node, x: node.x + (i === 0 ? -20 : 20) } : node;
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
              <Piece index={i} color={playerColor(i, names)} ghost={ghost} active={active} ghostRound={ghostRound} />
            </g>
          );
        })}
      </svg>
      {/* Zoomen per Finger oder Mausrad; nur wenn hineingezoomt ist, ein kleiner Knopf zurück zur ganzen Karte.
          Der Vollbild-Knopf steht ganz unten, damit er nicht wandert, wenn der andere dazukommt. */}
      <div className="zoom-controls compact">
        {zp.zoomed && (
          <button onClick={zp.reset} aria-label="Ganze Karte" title="Ganze Karte">⤢</button>
        )}
        {canFullscreen && (
          <button
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? 'Vollbild verlassen' : 'Vollbild'}
            title={fullscreen ? 'Vollbild verlassen' : 'Vollbild'}
          >
            <FullscreenIcon exit={fullscreen} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * Tageszeit über dem Stadtplan: eine Farbschicht, mit der die Häuser multipliziert werden,
 * und warme Laternen an jeder Haltestelle, die mit der Dunkelheit aufleuchten.
 * Liegt über Straßen und Linien, aber unter Schildern und Figuren – die bleiben immer gut lesbar.
 */
const NightLayer = memo(function NightLayer({ map, hour }: { map: GameMap; hour: number }) {
  const sky = skyAt(hour);
  return (
    <g className="night" pointerEvents="none">
      <defs>
        <radialGradient id="night-lamp">
          <stop offset="0" stopColor="#ffd27a" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#ffb347" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ff9a2e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect className="night-tint" width={map.width} height={map.height} rx={14} style={{ fill: sky.tint, opacity: sky.tintOpacity }} />
      <g className="night-lamps" style={{ opacity: sky.lamps * 0.75 }}>
        {map.nodes.map((n) => (
          <circle key={n.id} cx={n.x} cy={n.y} r={42} fill="url(#night-lamp)" />
        ))}
      </g>
    </g>
  );
});

type Pos = Map<number, { x: number; y: number }>;
const pts = (ids: number[], pos: Pos) => ids.map((id) => `${pos.get(id)!.x},${pos.get(id)!.y}`).join(' ');

/** Ein Weg in der Rekonstruktion: dunkler (bzw. heller) Rand, kräftige Farbe, Punkte an jedem Halt. */
function Trail({ line, pos }: { line: TrailLine; pos: Pos }) {
  const { color, points, schatten, fresh } = line;
  const casing = schatten ? '#fff6e2' : '#140d08';
  const done = fresh ? points.slice(0, -1) : points;
  const last = fresh && points.length > 1 ? points.slice(-2) : null;
  const start = pos.get(points[0])!;
  return (
    <g className="trail" pointerEvents="none" strokeLinecap="round" strokeLinejoin="round" fill="none">
      {done.length > 1 && (
        <>
          <polyline points={pts(done, pos)} stroke={casing} strokeWidth={12} strokeOpacity={0.85} />
          <polyline points={pts(done, pos)} stroke={color} strokeWidth={6} />
        </>
      )}
      {last && (
        <g key={points.length} className="trail-fresh">
          <polyline pathLength={1} points={pts(last, pos)} stroke={casing} strokeWidth={12} strokeOpacity={0.85} />
          <polyline pathLength={1} points={pts(last, pos)} stroke={color} strokeWidth={6} />
        </g>
      )}
      {/* Start als Ring, jeder Halt als Punkt */}
      <circle cx={start.x} cy={start.y} r={9} stroke={casing} strokeWidth={8} />
      <circle cx={start.x} cy={start.y} r={9} stroke={color} strokeWidth={4} />
      {done.slice(1).map((id, k) => {
        const n = pos.get(id)!;
        return <circle key={k} cx={n.x} cy={n.y} r={5.5} fill={color} stroke={casing} strokeWidth={3} />;
      })}
    </g>
  );
}

/** Spielfigur (Fuß bei y = 0): runder Sockel mit Kante, Körper, Kragen, Kopf. */
const PAWN_BASE_SIDE = 'M -16 -5 L -16 0 A 16 5 0 0 0 16 0 L 16 -5 Z';
const PAWN_BODY = 'M -13 -6 C -12 -12 -8 -14 -6 -18 L -4.5 -27 L 4.5 -27 L 6 -18 C 8 -14 12 -12 13 -6 Z';
const PAWN_COLLAR = { cy: -27, rx: 8.5, ry: 3.2 };
const PAWN_HEAD = { cy: -40, r: 12 };
/** Gesamtumriss (für den hellen Rand). */
const PAWN_SILHOUETTE =
  'M -16 -5 L -16 0 A 16 5 0 0 0 16 0 L 16 -5 A 16 5 0 0 0 -16 -5 Z ' + PAWN_BODY;

/** Hex-Farbe mit Weiß (t > 0) oder Schwarz (t < 0) mischen. */
function shade(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t));
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix);
  return `rgb(${r}, ${g}, ${b})`;
}

interface PieceProps {
  index: number;
  color: string;
  ghost: boolean;
  active: boolean;
  ghostRound?: number | null;
}

/**
 * Spielfigur wie ein gedrechselter Brettspiel-Pöppel mit Licht von links oben: Verläufe auf Sockel,
 * Körper und Kopf, Glanzlicht, weicher Schlagschatten. Sie steht über dem Haltestellenschild
 * (die Nummer bleibt lesbar), dazu ein Farbring um das Schild.
 */
function Piece({ index, color, ghost, active, ghostRound }: PieceProps) {
  const schatten = index === 0;
  const base = color;
  // Der Schatten ist fast schwarz – etwas aufhellen, damit die Rundung sichtbar wird.
  const mid = schatten ? '#2a2d36' : base;
  const light = shade(mid, schatten ? 0.35 : 0.55);
  const dark = shade(mid, schatten ? -0.6 : -0.42);
  const halo = schatten ? '#ff2e4d' : '#fffdf7';
  const id = `pc${index}`;
  const ring = ghost || schatten ? '#ff2e4d' : base;
  const dash = ghost ? '5 4' : undefined;

  return (
    <>
      {/* Ring um das Feld */}
      <circle r={23} fill="none" stroke="#14161c" strokeWidth={active ? 10 : 8} opacity={ghost ? 0.4 : 0.85} strokeDasharray={dash} />
      <circle r={23} fill="none" stroke={ring} strokeWidth={active ? 6 : 4.5} strokeDasharray={dash} />
      <g className="pin">
        <g transform="translate(0 -15) scale(1.15)">
          <defs>
            <linearGradient id={`${id}-body`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={light} />
              <stop offset="0.38" stopColor={mid} />
              <stop offset="1" stopColor={dark} />
            </linearGradient>
            <radialGradient id={`${id}-head`} cx="0.36" cy="0.32" r="0.75">
              <stop offset="0" stopColor={light} />
              <stop offset="0.45" stopColor={mid} />
              <stop offset="1" stopColor={dark} />
            </radialGradient>
            <linearGradient id={`${id}-top`} x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor={light} />
              <stop offset="1" stopColor={mid} />
            </linearGradient>
          </defs>

          {/* Schlagschatten nach rechts unten (Licht von links oben) */}
          <ellipse cx={6} cy={2} rx={19} ry={6} fill="rgba(10,10,5,0.35)" filter="url(#piece-blur)" />

          {ghost ? (
            <g fill="rgba(255, 46, 77, 0.28)" stroke="#ff2e4d" strokeWidth={2.2} strokeDasharray={dash}>
              <path d={PAWN_SILHOUETTE} />
              <circle cx={0} cy={PAWN_HEAD.cy} r={PAWN_HEAD.r} />
            </g>
          ) : (
            <>
              {/* Heller Rand um die ganze Figur */}
              <g fill="none" stroke={halo} strokeWidth={active ? 8 : 6} strokeLinejoin="round">
                <path d={PAWN_SILHOUETTE} />
                <circle cx={0} cy={PAWN_HEAD.cy} r={PAWN_HEAD.r} />
              </g>
              <g stroke="#14161c" strokeWidth={1.6} strokeLinejoin="round">
                {/* Sockel: Kante, Oberseite */}
                <path d={PAWN_BASE_SIDE} fill={dark} />
                <ellipse cx={0} cy={-5} rx={16} ry={5} fill={`url(#${id}-top)`} />
                <path d={PAWN_BODY} fill={`url(#${id}-body)`} />
                <ellipse cx={0} cy={PAWN_COLLAR.cy} rx={PAWN_COLLAR.rx} ry={PAWN_COLLAR.ry} fill={`url(#${id}-top)`} />
                <circle cx={0} cy={PAWN_HEAD.cy} r={PAWN_HEAD.r} fill={`url(#${id}-head)`} />
              </g>
              {/* Glanzlichter */}
              <ellipse cx={-4.5} cy={PAWN_HEAD.cy - 5} rx={3.6} ry={2.6} fill="#fff" opacity={schatten ? 0.35 : 0.75} transform={`rotate(-30 -4.5 ${PAWN_HEAD.cy - 5})`} />
              <path d="M -9 -8 C -8.5 -12 -6 -14 -4.6 -18" stroke="#fff" strokeWidth={1.8} fill="none" strokeLinecap="round" opacity={schatten ? 0.3 : 0.6} />
              <path d="M -12 -2.5 A 15 4 0 0 0 -4 0.6" stroke="#fff" strokeWidth={1.2} fill="none" strokeLinecap="round" opacity={schatten ? 0.2 : 0.35} />
            </>
          )}
          <text
            x={0}
            y={PAWN_HEAD.cy + 5.5}
            textAnchor="middle"
            fontSize={15}
            fontWeight={900}
            fill={schatten ? '#fff' : '#14161c'}
            fontFamily="'Trebuchet MS', 'Segoe UI', sans-serif"
            style={{ paintOrder: 'stroke', stroke: schatten ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.55)', strokeWidth: 2.5 }}
          >
            {schatten ? (ghost ? '?' : 'S') : index}
          </text>
          {ghost && ghostRound != null && (
            <text x={18} y={-50} fontSize={13} fontWeight={800} fill="#ff2e4d" style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3 }}>
              R{ghostRound}
            </text>
          )}
        </g>
      </g>
    </>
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
 * Haltestellenschild: emailliertes Nummernschild. Unten farbige Bänder für Tram/Metro/Seilbahn,
 * oben Plaketten für Metro (M), Seilbahn (Gondel) und Fähre (Anker).
 */
export const StationSign = memo(function StationSign({ id, x, y, types, target, selected, activeColor, darkText, onTap }: SignProps) {
  const tram = types.has('tram');
  // Schnelle Linie der Stadt: Metro, in Felsenburg die Seilbahn
  const fast = types.has('metro') ? ('metro' as const) : types.has('seilbahn') ? ('seilbahn' as const) : null;
  const metro = fast !== null;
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
  const plate = selected ? activeColor : '#fbf2dc';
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
        <path d={bandPath(tram ? 0 : x0, x1, y1 - band, y1, r, !tram, true)} fill={TRANSPORT_COLOR[fast!]} />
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
      {fast === 'metro' && (
        <g transform={`translate(${x1 - 1} ${y0 + 1})`}>
          <circle r={7.2} fill={TRANSPORT_COLOR.metro} stroke="#fff" strokeWidth={1.6} />
          <text y={3} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#fff" fontFamily="'Trebuchet MS', sans-serif">
            M
          </text>
        </g>
      )}
      {fast === 'seilbahn' && (
        <g transform={`translate(${x1 - 1} ${y0 + 1})`}>
          <circle r={7.2} fill={TRANSPORT_COLOR.seilbahn} stroke="#fff" strokeWidth={1.6} />
          <path d="M-5 -3.6 L5 -1.4 M0 -2.5 V-0.6" stroke="#fff" strokeWidth={1} strokeLinecap="round" />
          <rect x={-2.8} y={-0.6} width={5.6} height={4.4} rx={1.2} fill="#fff" />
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

/** Weg eines Zuges über die Karte: Tram und Fähre folgen ihrer Strecke, sonst gerade Linie. */
function movePath(map: GameMap, m: RecentMove): number[] {
  const transport = m.ticket === 'schatten' ? 'faehre' : m.ticket;
  const e = map.edges.find((x) => x.transport === transport && ((x.a === m.from && x.b === m.to) || (x.a === m.to && x.b === m.from)));
  if (!e) return [m.from, m.to];
  const inner = e.via ?? [];
  return e.a === m.from ? [m.from, ...inner, m.to] : [m.from, ...[...inner].reverse(), m.to];
}

/** Blasse, gestrichelte Spur des letzten Zuges eines Detektivs: Ring am Start, Weg zum Ziel. */
function RecentTrail({ move, path, color, pos }: { move: RecentMove; path: number[]; color: string; pos: Pos }) {
  const start = pos.get(move.from);
  if (!start || path.some((id) => !pos.has(id))) return null;
  return (
    <g className="recent-trail" pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <polyline points={pts(path, pos)} stroke="#fff8e6" strokeOpacity={0.7} strokeWidth={11} />
      <polyline points={pts(path, pos)} stroke={color} strokeWidth={6} strokeDasharray="0.1 11" />
      <circle cx={start.x} cy={start.y} r={13} fill={color} fillOpacity={0.18} stroke={color} strokeWidth={3} strokeDasharray="4 4" />
    </g>
  );
}

/** Vier Ecken – nach außen (Vollbild) oder nach innen (Vollbild verlassen). Gezeichnet statt Schriftzeichen. */
function FullscreenIcon({ exit }: { exit: boolean }) {
  const d = exit
    ? 'M7 2v5H2 M13 2v5h5 M7 18v-5H2 M13 18v-5h5'
    : 'M2 7V2h5 M18 7V2h-5 M2 13v5h5 M18 13v5h-5';
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" style={{ display: 'block', margin: 'auto' }}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="square" />
    </svg>
  );
}
