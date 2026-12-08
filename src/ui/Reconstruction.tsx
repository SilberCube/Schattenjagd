import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { replayFrame, replayTrail } from '../game';
import type { GameMap, GameState, MoveTicket, TrailEntry } from '../game';
import { Board } from './Board';
import { playTicket, playSound } from './sound';
import { playerColor } from './theme';

const STEP_MS = 1300;
/** In der Modellstadt fahren die Figuren sichtbar – dort dauert ein Zug länger, ein Auftauchen noch länger. */
const STEP_MS_3D = 5200;
const REVEAL_MS_3D = 7000;

const Board3D = lazy(() => import('./Board3D'));

const VERB: Record<MoveTicket, string> = {
  rad: 'radelt nach',
  tram: 'nimmt die Tram nach',
  metro: 'fährt mit der Metro nach',
  seilbahn: 'schwebt mit der Seilbahn nach',
  schatten: 'verschwindet mit einem Schattenticket nach',
};

/** Ein Satz für den Polizeibericht zum Zug. */
function report(s: GameState, map: GameMap, positions: number[], entry: TrailEntry | null, last: boolean): string {
  if (!entry) {
    const start = replayFrame(s, 0).positions[0];
    return `Spielbeginn: ${s.players[0].name} taucht auf Feld ${start} unter.`;
  }
  const who = s.players[entry.player].name;
  const verb = entry.player !== 0 && entry.ticket === 'schatten' ? 'nimmt die Fähre nach' : VERB[entry.ticket];
  let text = `Runde ${entry.round} · ${who} ${verb} Feld ${entry.to}`;
  if (entry.player === 0 && s.rules.revealRounds.includes(entry.round)) text += ' – gesichtet!';
  if (last && s.status === 'detectives_won' && entry.player !== 0) text += ' – und stellt den Schatten!';
  else if (last && s.status === 'schatten_won') text += ' – der Schatten entkommt.';
  else if (!last) text += closeCall(s, map, positions, entry);
  return /[.!]$/.test(text) ? text : `${text}.`;
}

/** Knapp vorbei: Schatten und Detektiv nur eine Verbindung voneinander entfernt. */
function closeCall(s: GameState, map: GameMap, positions: number[], entry: TrailEntry): string {
  const near = (a: number, b: number) => (map.adjacency[a] ?? []).some((c) => c.to === b);
  if (entry.player === 0) {
    const who = s.players.filter((_, j) => j > 0 && near(positions[0], positions[j])).map((p) => p.name);
    return who.length ? ` – nur ein Feld neben ${who.join(' und ')}` : '';
  }
  return near(positions[entry.player], positions[0]) ? ' – nur ein Feld vom Schatten entfernt' : '';
}

interface Props {
  map: GameMap;
  /** Vollständiger Zustand am Spielende */
  state: GameState;
  /** In der Modellstadt (3D) abspielen */
  three?: boolean;
  onClose: () => void;
}

/** Spielt den Tathergang Zug für Zug auf der Karte ab. */
export function Reconstruction({ map, state, three = false, onClose }: Props) {
  const trail = useMemo(() => replayTrail(state), [state]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const frame = useMemo(() => replayFrame(state, step), [state, step]);
  const atEnd = step >= trail.length;
  const names = state.players.map((p) => p.name);

  useEffect(() => {
    if (!playing) return;
    if (atEnd) {
      setPlaying(false);
      return;
    }
    const revealed = frame.entry?.player === 0 && state.rules.revealRounds.includes(frame.entry.round);
    const wait = step === 0 ? 700 : !three ? STEP_MS : revealed ? REVEAL_MS_3D : STEP_MS_3D;
    const t = setTimeout(() => setStep((s) => s + 1), wait);
    return () => clearTimeout(t);
  }, [playing, step, atEnd, three, frame.entry, state.rules.revealRounds]);

  // Jeder Zug klingt wie sein Fahrschein
  useEffect(() => {
    if (!frame.entry) return;
    playTicket(frame.entry.ticket, 0.6);
    if (frame.entry.player === 0 && state.rules.revealRounds.includes(frame.entry.round)) playSound('pfiff', 0.5, 0.45);
  }, [frame.entry, state.rules.revealRounds]);

  const view = useMemo<GameState>(() => {
    const v = structuredClone(state);
    v.players.forEach((p, i) => (p.position = frame.positions[i]));
    // Zugliste und Fahrtentafel nur bis hierher (daran erkennt die Modellstadt das Verkehrsmittel)
    const done = trail.slice(0, step);
    if (v.trail) v.trail = done;
    v.log = v.log.slice(0, done.filter((t) => t.player === 0).length);
    return v;
  }, [state, frame, trail, step]);

  // Letztes Auftauchen bis zu diesem Zug – die Modellstadt setzt es in Szene
  const spotlight = useMemo(() => {
    for (let i = Math.min(step, trail.length) - 1; i >= 0; i--) {
      const t = trail[i];
      if (t.player === 0 && state.rules.revealRounds.includes(t.round)) return { node: t.to, key: `r${i}`, show: true };
    }
    return null;
  }, [trail, step, state.rules.revealRounds]);

  const go = (s: number) => {
    setPlaying(false);
    setStep(Math.max(0, Math.min(trail.length, s)));
  };

  const bar = (
    <div className="replay-bar" role="region" aria-label="Rekonstruktion des Tathergangs">
      <div className="replay-head">
        <span className="replay-title">Tathergang</span>
        <span className="replay-count">
          Zug {step} von {trail.length}
        </span>
      </div>
      <p className="replay-report">
        {frame.entry && <span className="dot" style={{ background: playerColor(frame.entry.player, names), borderColor: frame.entry.player === 0 ? 'var(--blut)' : undefined }} />}
        {report(state, map, frame.positions, frame.entry, atEnd && step > 0)}
      </p>
      <input
        type="range"
        min={0}
        max={trail.length}
        step={1}
        value={step}
        aria-label="Zug wählen"
        onChange={(e) => go(Number(e.target.value))}
      />
      <div className="replay-controls">
        <button className="ghost-btn small-btn" onClick={() => go(0)} aria-label="Zum Anfang">
          <Icon d="M6 5v14M18 6l-9 6 9 6z" />
        </button>
        <button className="ghost-btn small-btn" onClick={() => go(step - 1)} aria-label="Zug zurück">
          <Icon d="M16 6l-9 6 9 6z" />
        </button>
        <button
          className="primary small-btn replay-play"
          onClick={() => {
            if (atEnd) setStep(0);
            setPlaying((p) => !p || atEnd);
          }}
        >
          {playing ? 'Anhalten' : atEnd ? 'Nochmal' : 'Abspielen'}
        </button>
        <button className="ghost-btn small-btn" onClick={() => go(step + 1)} aria-label="Zug vor">
          <Icon d="M8 6l9 6-9 6z" />
        </button>
        <button className="ghost-btn small-btn" onClick={() => go(trail.length)} aria-label="Zum Ende">
          <Icon d="M6 6l9 6-9 6zM18 5v14" />
        </button>
        <button className="link-btn replay-close" onClick={onClose}>
          Schließen
        </button>
      </div>
    </div>
  );

  if (three) {
    return (
      <Suspense fallback={<div className="board board-loading">Modellstadt wird aufgebaut …</div>}>
        <Board3D
          map={map}
          view={view}
          schatten="visible"
          activeIndex={frame.entry?.player ?? null}
          targets={[]}
          selected={null}
          route={frame.paths[0]}
          spotlight={spotlight}
          paused={false}
          onTap={() => {}}
        >
          {bar}
        </Board3D>
      </Suspense>
    );
  }

  return (
    <Board
      map={map}
      view={view}
      schatten="visible"
      activeIndex={frame.entry?.player ?? null}
      targets={[]}
      selected={null}
      dim
      trails={[
        // Detektive unten, der Schatten obenauf
        ...frame.paths.slice(1).map((points, i) => ({ color: playerColor(i + 1, names), points, fresh: frame.entry?.player === i + 1 })),
        { color: '#e3263f', points: frame.paths[0], schatten: true, fresh: frame.entry?.player === 0 },
      ]}
      onTap={() => {}}
    >
      {bar}
    </Board>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
