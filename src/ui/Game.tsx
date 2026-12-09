import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  applyMove,
  canDeclareDouble,
  createGame,
  declareDouble,
  detectiveView,
  lastKnownPosition,
  applyAbility,
  legalMoves,
  mapDataOf,
  placeOf,
  revealedIntel,
  sperreTargets,
  schattenRoute,
} from '../game';
import type { AbilityAction, GameMap, GameState, MapData, MoveTicket } from '../game';
import { Board } from './Board';
import { CaseFile } from './CaseFile';
import { Extrablatt } from './Extrablatt';
import { MoveTransition } from './MoveTransition';
import { recordGame } from './records';
import { Newspaper } from './Paper';
import type { SchattenDisplay } from './Board';
import { MAX_HISTORY, clearGame, storeGame } from './savegame';
import type { SavedGame } from './savegame';
import type { SetupResult } from './Setup';
import { Reconstruction } from './Reconstruction';
import { Sidebar } from './Sidebar';
import { playSound } from './sound';
import { useGameHour } from './daytime';
import { useGameSounds, useTurnBuzz } from './useGameSounds';
import { useWakeLock } from './useWakeLock';
import { DeskScene } from './DeskScene';
import { supports3d } from './setupPrefs';

/** Die Modellstadt (Three.js) wird nur geladen, wenn jemand die 3D-Ansicht wählt. */
const Board3D = lazy(() => import('./Board3D'));
const CrimePhoto = lazy(() => import('./CrimePhoto'));

interface GameProps {
  map: GameMap;
  setup: SetupResult;
  saved?: SavedGame;
  onExit: () => void;
  /** Gleich noch eine Partie mit denselben Leuten; `swap`: der nächste wird Schatten */
  onRematch?: (swap: boolean) => void;
}

export function Game({ map, setup, saved, onExit, onRematch }: GameProps) {
  const [state, setState] = useState<GameState>(() => saved?.state ?? createGame(map, { ...setup, seed: Date.now(), startedAt: Date.now() }));
  /** Frühere Zustände für „Rückgängig". */
  const [history, setHistory] = useState<GameState[]>(() => saved?.history ?? []);
  /** Schatten hat bestätigt, dass nur er auf das Tablet schaut. Nach dem Neuladen immer gesperrt. */
  const [unlocked, setUnlocked] = useState(false);
  /** Nach dem Schatten-Zug: Tablet zurück an die Detektive. */
  const [handBack, setHandBack] = useState(saved?.handBack ?? false);
  const [selected, setSelected] = useState<number | null>(null);
  const [endOverlayClosed, setEndOverlayClosed] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  /** Spielende: Tathergang wird abgespielt */
  const [replay, setReplay] = useState(false);
  /** Spielende: Akte mit den Zahlen zum Fall */
  const [caseFile, setCaseFile] = useState(false);
  /** Einsatzleitung wählt das Feld für die Straßensperre */
  const [blockPick, setBlockPick] = useState(false);
  useEffect(() => setBlockPick(false), [state.turn, state.round]);

  const running = state.status === 'running';
  const three = setup.view === '3d' && supports3d(map.city);
  /** In der Modellstadt läuft erst die Schlussszene, dann kommt die Zeitung */
  const [finaleDone, setFinaleDone] = useState(false);
  /** Tatortfoto aus der Schlussszene der Modellstadt */
  const [photo, setPhoto] = useState<string | null>(null);
  const [showPhoto, setShowPhoto] = useState(false);
  useEffect(() => {
    if (running) {
      setPhoto(null);
      setShowPhoto(false);
    }
  }, [running]);
  useEffect(() => {
    if (running || !three) return;
    const t = setTimeout(() => setFinaleDone(true), 6500);
    return () => clearTimeout(t);
  }, [running, three]);
  useGameSounds(state);
  useTurnBuzz(state, true);
  const hour = useGameHour(state);
  const mapData = useMemo<MapData>(() => mapDataOf(map), [map]);
  useWakeLock(running);
  // Beendete Partie in die Ewige Tabelle (jede nur einmal)
  useEffect(() => {
    if (!running) recordGame(state, map);
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  // Automatisch speichern; ein beendetes Spiel wird nicht mehr zum Fortsetzen angeboten.
  useEffect(() => {
    if (running) storeGame({ mapName: map.name, map: mapData, setup, state, history, handBack });
    else clearGame();
  }, [running, map.name, mapData, setup, state, history, handBack]);

  const schattenTurn = running && state.turn === 0;
  const secret = (schattenTurn && unlocked) || !running;
  const view = useMemo(() => (secret ? state : detectiveView(state)), [secret, state]);

  const overlay: 'end' | 'toSchatten' | 'handBack' | 'quit' | null = confirmQuit
    ? 'quit'
    : !running && !endOverlayClosed && (finaleDone || !three)
      ? 'end'
      : schattenTurn && !unlocked
        ? 'toSchatten'
        : handBack
          ? 'handBack'
          : null;

  // Rückgängig darf nur, wer gerade auf das Tablet schaut – und nur eigene Züge:
  // Detektive nie über den Zug des Schattens hinweg, der Schatten nur innerhalb seines Zuges.
  const prev = history.at(-1);
  const undoSide: 'detectives' | 'schatten' | null = !running || !prev
    ? null
    : overlay === 'handBack' || (overlay === null && schattenTurn)
      ? prev.turn === 0
        ? 'schatten'
        : null
      : (overlay === null || overlay === 'toSchatten') && prev.turn !== 0
        ? 'detectives'
        : null;

  const moves = running && !overlay ? legalMoves(state, map) : [];
  const targets = [...new Set(moves.map((m) => m.to))];
  const options = selected === null ? [] : moves.filter((m) => m.to === selected);

  const lastKnown = lastKnownPosition(state);
  const lastKnownRound = lastKnown === null ? null : [...state.log].reverse().find((l) => l.revealed)!.round;
  const schattenDisplay: SchattenDisplay = secret ? 'visible' : lastKnown === null ? 'hidden' : 'ghost';

  const blockTargets = blockPick ? sperreTargets(state, map) : [];
  const onTap = (id: number) => {
    if (blockPick) {
      if (blockTargets.includes(id)) onAbility({ kind: 'sperre', node: id });
      return;
    }
    setSelected(targets.includes(id) && id !== selected ? id : null);
  };

  const push = (next: GameState) => {
    // Hat der Schritt etwas über den Schatten verraten, gibt es kein Zurück mehr
    const intel = revealedIntel(state, next);
    setHistory((h) => (intel ? [] : [...h, state].slice(-MAX_HISTORY)));
    setSelected(null);
    setState(next);
  };

  const onTicket = (ticket: MoveTicket) => {
    if (selected === null) return;
    const next = applyMove(state, map, { to: selected, ticket });
    const schattenDone = state.turn === 0 && (next.turn !== 0 || next.status !== 'running');
    if (schattenDone) {
      setUnlocked(false);
      if (next.status === 'running') {
        setHandBack(true);
        playSound('stempel', 0.8, 0.7);
      }
    }
    push(next);
  };

  const onDouble = () => push(declareDouble(state));

  function onAbility(action: AbilityAction) {
    setBlockPick(false);
    push(applyAbility(state, map, action));
  }

  const undo = () => {
    if (!prev || !undoSide) return;
    if (overlay === 'handBack') {
      // Schatten nimmt seinen Zug zurück, bevor er das Tablet weitergibt.
      setHandBack(false);
      setUnlocked(true);
    }
    setHistory((h) => h.slice(0, -1));
    setSelected(null);
    setState(prev);
  };

  const quit = () => (running ? setConfirmQuit(true) : onExit());

  return (
    <div className="game">
      <DeskScene subtle />
      {replay && !running ? (
        <Reconstruction map={map} state={state} three={three} onClose={() => setReplay(false)} />
      ) : three ? (
        <Suspense fallback={<div className="board board-loading">Modellstadt wird aufgebaut …</div>}>
          <Board3D
            map={map}
            view={view}
            hour={hour}
            schatten={schattenDisplay}
            ghostRound={lastKnownRound}
            activeIndex={running ? state.turn : null}
            targets={blockPick ? blockTargets : targets}
            selected={selected}
            route={secret ? schattenRoute(state) : undefined}
            spotlight={lastKnown === null ? null : { node: lastKnown, key: String(lastKnownRound), show: schattenDisplay === 'ghost' }}
            paused={overlay !== null}
            onTap={onTap}
            onPhoto={setPhoto}
          >
            {running && <MoveTransition view={view} paused={overlay !== null} />}
            {running && <Extrablatt map={map} view={view} paused={overlay !== null} />}
          </Board3D>
        </Suspense>
      ) : (
        <Board
          map={map}
          view={view}
          hour={hour}
          schatten={schattenDisplay}
          ghostRound={lastKnownRound}
          activeIndex={running ? state.turn : null}
          targets={blockPick ? blockTargets : targets}
          selected={selected}
          route={secret ? schattenRoute(state) : undefined}
          recent={running}
          follow
          onTap={onTap}
        >
          {running && <MoveTransition view={view} paused={overlay !== null} />}
          {running && <Extrablatt map={map} view={view} paused={overlay !== null} />}
        </Board>
      )}
      <Sidebar
        view={view}
        city={map.city}
        hour={hour}
        secret={secret}
        selected={selected}
        options={options}
        canDouble={canDeclareDouble(state)}
        canUndo={overlay === null && undoSide !== null}
        ability={
          running && overlay === null
            ? {
                picking: blockPick,
                onUse: onAbility,
                onPick: () => {
                  setSelected(null);
                  setBlockPick(true);
                },
                onCancelPick: () => setBlockPick(false),
              }
            : undefined
        }
        onTicket={onTicket}
        onCancel={() => setSelected(null)}
        onDouble={onDouble}
        onUndo={undo}
        onNewGame={quit}
        onReplay={running ? undefined : () => setReplay(true)}
        onRematch={running ? undefined : onRematch}
      />

      {overlay === 'toSchatten' && (
        <div className="overlay opaque">
          <div className="overlay-card envelope">
            <div className="seal">S</div>
            <h2>Vertraulich – nur für {state.players[0].name}</h2>
            <p>Detektive, wegschauen! Der Schatten zieht {state.round === 0 ? 'zum ersten Mal' : `in Runde ${state.round + 1}`}.</p>
            {state.rules.revealRounds.includes(state.round + 1) && (
              <p className="warn">Achtung: In dieser Runde musst du auftauchen!</p>
            )}
            <button
              className="primary big"
              onClick={() => {
                setUnlocked(true);
                playSound('papier');
              }}
            >
              Ich bin {state.players[0].name} – Umschlag öffnen
            </button>
            {undoSide === 'detectives' && (
              <button className="link-btn" onClick={undo}>
                ↶ Letzten Detektiv-Zug zurücknehmen
              </button>
            )}
          </div>
        </div>
      )}

      {overlay === 'handBack' && (
        <div className="overlay opaque">
          <div className="overlay-card">
            <div className="stamp">Zug notiert</div>
            <h2>Umschlag schließen</h2>
            <p>Gib das Tablet zurück an die Detektive.</p>
            {state.log.at(-1)?.revealed && (
              <div className="notice">
                <div className="notice-head">Schatten gesichtet!</div>
                <div className="type">
                  Zeugen melden ihn {placeOf(map, state.log.at(-1)!.position)} (Feld {state.log.at(-1)!.position}).
                </div>
              </div>
            )}
            <button className="primary big" onClick={() => setHandBack(false)}>
              Weiter – {state.players[state.turn].name} ist dran
            </button>
            {undoSide === 'schatten' && (
              <button className="link-btn" onClick={undo}>
                ↶ Schatten-Zug zurücknehmen
              </button>
            )}
          </div>
        </div>
      )}

      {overlay === 'end' && (
        <div className="overlay">
          <Newspaper
            detectivesWon={state.status === 'detectives_won'}
            round={state.round}
            buttons={
              <>
                <button
                  className="ghost-btn"
                  onClick={() => {
                    setEndOverlayClosed(true);
                    setReplay(true);
                  }}
                >
                  Tathergang ansehen
                </button>
                <button className="ghost-btn" onClick={() => setCaseFile(true)}>
                  Zahlen zum Fall
                </button>
                {photo && (
                  <button className="ghost-btn" onClick={() => setShowPhoto(true)}>
                    Tatortfoto
                  </button>
                )}
                {onRematch ? (
                  <>
                    <button className="primary" onClick={() => onRematch(false)}>
                      Revanche
                    </button>
                    <button className="ghost-btn" onClick={() => onRematch(true)}>
                      Revanche – {state.players[1].name} wird Schatten
                    </button>
                  </>
                ) : (
                  <button className="primary" onClick={onExit}>
                    Neues Spiel
                  </button>
                )}
              </>
            }
            footer={
              onRematch && (
                <button className="link-btn" onClick={onExit}>
                  Zur Startseite
                </button>
              )
            }
          >
            {state.endReason}
          </Newspaper>
        </div>
      )}

      {caseFile && !running && <CaseFile map={map} state={state} onClose={() => setCaseFile(false)} />}
      {showPhoto && photo && !running && (
        <Suspense fallback={null}>
          <CrimePhoto map={map} state={state} photo={photo} onClose={() => setShowPhoto(false)} />
        </Suspense>
      )}

      {overlay === 'quit' && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>Spiel wirklich beenden?</h2>
            <p>Der gespeicherte Spielstand wird gelöscht. Zum Pausieren einfach die App schließen – das Spiel wird automatisch gespeichert.</p>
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
