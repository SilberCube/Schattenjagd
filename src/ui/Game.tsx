import { useMemo, useState } from 'react';
import {
  applyMove,
  canDeclareDouble,
  createGame,
  declareDouble,
  detectiveView,
  lastKnownPosition,
  legalMoves,
  schattenRoute,
} from '../game';
import type { GameMap, GameState, MoveTicket } from '../game';
import { Board } from './Board';
import type { SchattenDisplay } from './Board';
import type { SetupResult } from './Setup';
import { Sidebar } from './Sidebar';

interface GameProps {
  map: GameMap;
  setup: SetupResult;
  onExit: () => void;
}

export function Game({ map, setup, onExit }: GameProps) {
  const [state, setState] = useState<GameState>(() => createGame(map, { ...setup, seed: Date.now() }));
  /** Schatten hat bestätigt, dass nur er auf das Tablet schaut. */
  const [unlocked, setUnlocked] = useState(false);
  /** Nach dem Schatten-Zug: Tablet zurück an die Detektive. */
  const [handBack, setHandBack] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [endOverlayClosed, setEndOverlayClosed] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);

  const running = state.status === 'running';
  const schattenTurn = running && state.turn === 0;
  const secret = (schattenTurn && unlocked) || !running;
  const view = useMemo(() => (secret ? state : detectiveView(state)), [secret, state]);

  const overlay: 'end' | 'toSchatten' | 'handBack' | 'quit' | null = confirmQuit
    ? 'quit'
    : !running && !endOverlayClosed
      ? 'end'
      : schattenTurn && !unlocked
        ? 'toSchatten'
        : handBack
          ? 'handBack'
          : null;

  const moves = running && !overlay ? legalMoves(state, map) : [];
  const targets = [...new Set(moves.map((m) => m.to))];
  const options = selected === null ? [] : moves.filter((m) => m.to === selected);

  const lastKnown = lastKnownPosition(state);
  const lastKnownRound = lastKnown === null ? null : [...state.log].reverse().find((l) => l.revealed)!.round;
  const schattenDisplay: SchattenDisplay = secret ? 'visible' : lastKnown === null ? 'hidden' : 'ghost';

  const onTap = (id: number) => setSelected(targets.includes(id) && id !== selected ? id : null);

  const onTicket = (ticket: MoveTicket) => {
    if (selected === null) return;
    const next = applyMove(state, map, { to: selected, ticket });
    const schattenDone = state.turn === 0 && (next.turn !== 0 || next.status !== 'running');
    if (schattenDone) {
      setUnlocked(false);
      if (next.status === 'running') setHandBack(true);
    }
    setSelected(null);
    setState(next);
  };

  const onDouble = () => {
    setSelected(null);
    setState(declareDouble(state));
  };

  const quit = () => (running ? setConfirmQuit(true) : onExit());

  return (
    <div className="game">
      <Board
        map={map}
        view={view}
        schatten={schattenDisplay}
        ghostRound={lastKnownRound}
        activeIndex={running ? state.turn : null}
        targets={targets}
        selected={selected}
        route={secret ? schattenRoute(state) : undefined}
        onTap={onTap}
      />
      <Sidebar
        view={view}
        secret={secret}
        selected={selected}
        options={options}
        canDouble={canDeclareDouble(state)}
        onTicket={onTicket}
        onCancel={() => setSelected(null)}
        onDouble={onDouble}
        onNewGame={quit}
      />

      {overlay === 'toSchatten' && (
        <div className="overlay opaque">
          <div className="overlay-card">
            <div className="overlay-icon">🕶️</div>
            <h2>Tablet an {state.players[0].name}</h2>
            <p>Detektive, wegschauen! Der Schatten zieht {state.round === 0 ? 'zum ersten Mal' : `in Runde ${state.round + 1}`}.</p>
            {state.rules.revealRounds.includes(state.round + 1) && (
              <p className="warn">Achtung: In dieser Runde musst du auftauchen!</p>
            )}
            <button className="primary big" onClick={() => setUnlocked(true)}>
              Ich bin {state.players[0].name} – aufdecken
            </button>
          </div>
        </div>
      )}

      {overlay === 'handBack' && (
        <div className="overlay opaque">
          <div className="overlay-card">
            <div className="overlay-icon">🔍</div>
            <h2>Zug ausgeführt</h2>
            <p>Gib das Tablet zurück an die Detektive.</p>
            {state.log.at(-1)?.revealed && (
              <p className="warn">Der Schatten ist aufgetaucht: Feld {state.log.at(-1)!.position}!</p>
            )}
            <button className="primary big" onClick={() => setHandBack(false)}>
              Weiter – {state.players[state.turn].name} ist dran
            </button>
          </div>
        </div>
      )}

      {overlay === 'end' && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-icon">{state.status === 'detectives_won' ? '🚔' : '🌫️'}</div>
            <h2>{state.status === 'detectives_won' ? 'Die Detektive gewinnen!' : 'Der Schatten entkommt!'}</h2>
            <p>{state.endReason}</p>
            <div className="overlay-buttons">
              <button className="ghost-btn" onClick={() => setEndOverlayClosed(true)}>
                Route ansehen
              </button>
              <button className="primary" onClick={onExit}>
                Neues Spiel
              </button>
            </div>
          </div>
        </div>
      )}

      {overlay === 'quit' && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>Spiel wirklich beenden?</h2>
            <p>Der aktuelle Spielstand geht verloren.</p>
            <div className="overlay-buttons">
              <button className="ghost-btn" onClick={() => setConfirmQuit(false)}>
                Weiterspielen
              </button>
              <button className="primary danger" onClick={onExit}>
                Beenden
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
