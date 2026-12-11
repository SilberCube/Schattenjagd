import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ABILITY_INFO,
  CITY_MAPS,
  MAX_DETECTIVES,
  MIN_DETECTIVES,
  canDeclareDouble,
  lastKnownPosition,
  legalMoves,
  schattenRoute,
  sperreTargets,
} from '../game';
import type { AbilityAction, CityId, GameMap, MoveTicket } from '../game';
import { joinLink, useRoom } from '../online/client';
import type { RoomConnection } from '../online/client';
import type { RoomView, SeatView } from '../online/protocol';
import { Board } from './Board';
import type { SchattenDisplay } from './Board';
import { LogoMark, Newspaper } from './Paper';
import { MapPhoto } from './MapPhoto';
import { QrCode } from './QrCode';
import { Reconstruction } from './Reconstruction';
import { Sidebar } from './Sidebar';
import { AbilityModeRow, randomRoles } from './Abilities';
import { RolesPage } from './RolesPage';
import type { AbilityMode } from './Abilities';
import { CaseFile } from './CaseFile';
import { SmallGroupNote } from './SmallGroupNote';
import { Extrablatt } from './Extrablatt';
import { recordGame } from './records';
import { MoveTransition } from './MoveTransition';
import { useGameHour } from './daytime';
import { useGameSounds, useTurnBuzz } from './useGameSounds';
import { DeskScene } from './DeskScene';
import { playerColor } from './theme';
import { loadPrefs, savePrefs, supports3d } from './setupPrefs';
import type { BoardView } from './setupPrefs';

/** Die Modellstadt (Three.js) wird nur geladen, wenn dieses Gerät die 3D-Ansicht wählt. */
const Board3D = lazy(() => import('./Board3D'));
const CrimePhoto = lazy(() => import('./CrimePhoto'));
import { useWakeLock } from './useWakeLock';

interface OnlineRoomProps {
  code: string;
  /** forget: Raum gibt es nicht mehr → nicht mehr zum Fortsetzen anbieten. */
  onLeave: (forget: boolean) => void;
}

/** Online-/Hybrid-Spiel: Warteraum und Spiel eines Raums. */
export function OnlineRoom({ code, onLeave: leave }: OnlineRoomProps) {
  const conn = useRoom(code);
  const onLeave = () => leave(false);
  const { status, room, map, error } = conn;
  /** Ansicht wählt jedes Gerät für sich (wird für das nächste Mal gemerkt). */
  const [boardView, setBoardView] = useState<BoardView>(() => loadPrefs().view);
  const chooseView = (v: BoardView) => {
    setBoardView(v);
    savePrefs({ ...loadPrefs(), view: v });
  };

  let body;
  if (status === 'unbekannt') {
    body = (
      <div className="setup">
        <DeskScene />
        <div className="setup-card">
          <h2>Raum {code} nicht gefunden</h2>
          <p className="muted">Der Code stimmt nicht, oder der Raum ist abgelaufen (nach 3 Tagen ohne Zug).</p>
          <button className="primary big" onClick={() => leave(true)}>
            Zurück
          </button>
        </div>
      </div>
    );
  } else if (!room || !map) {
    body = (
      <div className="setup">
        <DeskScene />
        <div className="setup-card">
          <h2>Raum {code}</h2>
          <p className="muted">{status === 'getrennt' ? 'Server nicht erreichbar – versuche es weiter …' : 'Verbinde …'}</p>
          <button className="ghost-btn big" onClick={onLeave}>
            Abbrechen
          </button>
        </div>
      </div>
    );
  } else if (room.phase === 'lobby') {
    body = <Lobby room={room} map={map} city={map.city} conn={conn} onLeave={onLeave} view={boardView} onView={chooseView} />;
  } else {
    body = <OnlineGame room={room} map={map} conn={conn} onLeave={onLeave} three={boardView === '3d' && supports3d(map.city)} />;
  }

  return (
    <>
      {body}
      {room && <ConnectionToast conn={conn} />}
      {error && <div className="toast bad">{error}</div>}
    </>
  );
}

/**
 * Zustand der Verbindung unten über der Karte: bei Abbruch mit Countdown bis zum nächsten Versuch
 * und „Jetzt verbinden“, danach kurz „Wieder verbunden“.
 */
function ConnectionToast({ conn }: { conn: RoomConnection }) {
  const { status, retryAt, reconnected, reconnect } = conn;
  // Nur zum Neuzeichnen des Countdowns; die Zeit selbst wird beim Zeichnen gelesen
  const [, setTick] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    if (status !== 'getrennt') return;
    const t = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [status]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (status === 'getrennt') {
    const secs = retryAt === null ? null : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
    return (
      <div className="toast bad net conn" role="status">
        <span className="conn-dot" />
        <span>
          {online ? 'Verbindung unterbrochen' : 'Kein Internet'}
          <span className="conn-sub">{secs === null || secs === 0 ? ' – verbinde neu …' : ` – neuer Versuch in ${secs} s`}</span>
        </span>
        <button className="ghost-btn small-btn" onClick={reconnect}>
          Jetzt verbinden
        </button>
      </div>
    );
  }
  if (reconnected && status === 'verbunden') {
    return (
      <div className="toast net conn" role="status">
        <span className="conn-dot ok" />
        Wieder verbunden
      </div>
    );
  }
  return null;
}

// ---------- Warteraum ----------

function Lobby({
  room,
  map,
  city,
  conn,
  onLeave,
  view,
  onView,
}: {
  room: RoomView;
  map: GameMap;
  city?: CityId;
  conn: RoomConnection;
  onLeave: () => void;
  view: BoardView;
  onView: (v: BoardView) => void;
}) {
  const can3d = supports3d(city);
  const { send } = conn;
  const link = joinLink(room.code);
  const [copied, setCopied] = useState(false);
  const mineCount = room.seats.filter((s) => s.mine).length;
  const allTaken = room.seats.every((s) => s.taken);
  const ab = room.abilities;
  const abMode: AbilityMode = !ab.on ? 'aus' : ab.random ? 'zufall' : 'wahl';
  // Rollenwahl als eigene Seite (wie auf der Startseite); zuerst der eigene Platz
  const [rolesOpen, setRolesOpen] = useState(false);
  const firstMine = room.seats.findIndex((s) => s.index > 0 && s.mine);
  const [roleFor, setRoleFor] = useState(Math.max(0, firstMine - 1));
  const openRoles = (i?: number) => {
    setRoleFor(i ?? Math.max(0, room.seats.findIndex((s) => s.index > 0 && s.mine) - 1));
    setRolesOpen(true);
  };

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Schattenjagd', text: `Spiel mit! Raum ${room.code}`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Teilen abgebrochen
    }
  };

  /** Hybrid in einem Tipp: dieses Gerät übernimmt alle freien Detektiv-Plätze. */
  const takeAllDetectives = () => {
    for (const s of room.seats) if (s.index > 0 && !s.taken) send({ t: 'claim', seat: s.index });
  };
  const seatNames = room.seats.slice(0, room.detectiveCount + 1).map((s) => s.name);
  const blurb = CITY_MAPS.find((c) => c.id === city)?.blurb ?? `${map.nodes.length} Felder`;

  return (
    <div className="setup dossier">
      <DeskScene />
      <div className="setup-card lobby">
        <div className="sheet-left">
          <div className="map-hero-frame">
            <MapPhoto choice={{ id: city ?? 'eigene', map, name: room.mapName }} className="shown" />
            {/* Raum-Code und QR groß auf dem Foto: Mitspieler scannen ihn direkt vom Tablet */}
            <div className="lobby-code">
              <div>
                <span className="case-note-tag">Raum-Code</span>
                <div className="room-code">{room.code}</div>
                <button className="link-btn inline" onClick={share}>
                  {copied ? 'Link kopiert ✓' : 'Link teilen'}
                </button>
              </div>
              <QrCode text={link} size={132} />
            </div>
            <div className="map-hero-caption">
              <strong>{room.mapName}</strong>
              <span>{blurb}</span>
            </div>
          </div>
          <p className="lobby-scan">
            Mitspieler scannen den QR-Code oder geben den Code unter „Online-Spiel beitreten“ ein. Hybrid: Das Tablet übernimmt alle
            Detektive, der Schatten spielt geheim am eigenen Handy.
          </p>
          <div className="view-choice">
            <span className="map-choice-label">Ansicht</span>
            <div className="map-chips">
              <button className={view === '2d' || !can3d ? 'chip wide active' : 'chip wide'} onClick={() => onView('2d')}>
                Stadtplan
              </button>
              <button className={view === '3d' && can3d ? 'chip wide active' : 'chip wide'} disabled={!can3d} onClick={() => onView('3d')}>
                Modellstadt 3D
              </button>
            </div>
            <p className="map-blurb">{!can3d ? '3D gibt es für diese Karte noch nicht.' : 'Gilt nur für dieses Gerät.'}</p>
          </div>
        </div>

        <div className="sheet-right">
          <div className="setup-head">
            <div className="file-no">Online &amp; Hybrid · {room.host ? 'du bist Gastgeber' : 'Gast'}</div>
            <div className="title-row">
              <LogoMark />
              <h1>Warteraum</h1>
            </div>
          </div>

          <div className="count-row">
            <span>Detektive</span>
            {Array.from({ length: MAX_DETECTIVES - MIN_DETECTIVES + 1 }, (_, i) => i + MIN_DETECTIVES).map((n) => (
              <button
                key={n}
                className={n === room.detectiveCount ? 'chip active' : 'chip'}
                disabled={!room.host && n !== room.detectiveCount}
                onClick={() => room.host && send({ t: 'count', detectives: n })}
              >
                {n}
              </button>
            ))}
          </div>
          <SmallGroupNote detectives={room.detectiveCount} city={city} />

          {room.host ? (
            <AbilityModeRow
              mode={abMode}
              onChange={(m) => {
                send({ t: 'abilities', on: m !== 'aus', random: m !== 'wahl' });
                if (m === 'wahl') openRoles();
              }}
            />
          ) : (
            <div className="count-row ability-row">
              <span>Fähigkeiten</span>
              <span className="muted small">{!ab.on ? 'aus' : ab.random ? 'werden zufällig verteilt' : 'jeder wählt seine Rolle'}</span>
            </div>
          )}

          <ul className="seats">
            {room.seats.map((s) => (
              <Fragment key={s.index}>
                <SeatRow seat={s} seatNames={seatNames} host={room.host} send={send} blocked={s.index === 0 ? mineCount > 0 : room.seats[0].mine} />
                {s.index > 0 && (
                  <li className="seat-role">
                    {/* Rolle als kleine Zeile unter dem Platz – Platz immer reserviert, damit nichts springt */}
                    <button
                      className={abMode === 'wahl' ? 'det-role' : 'det-role hidden'}
                      tabIndex={abMode === 'wahl' ? 0 : -1}
                      onClick={() => openRoles(s.index - 1)}
                    >
                      {ab.roles[s.index] ? ABILITY_INFO[ab.roles[s.index]!].role : 'Rolle wird ausgelost'}
                    </button>
                  </li>
                )}
              </Fragment>
            ))}
            {/* Plätze, die gerade nicht mitspielen: blass, damit die Liste nicht springt */}
            {Array.from({ length: MAX_DETECTIVES - room.detectiveCount }, (_, k) => room.detectiveCount + 1 + k).map((i) => (
              <Fragment key={i}>
                <li
                  className={room.host ? 'seat off can-add' : 'seat off'}
                  onClick={room.host ? () => send({ t: 'count', detectives: i }) : undefined}
                >
                  <span className="dot" style={{ background: playerColor(i, seatNames) }} />
                  <span className="seat-name">Detektiv {i}</span>
                  <span className="seat-status">nicht dabei</span>
                  <span className="small-btn" />
                </li>
                <li className="seat-role">
                  <span className="det-role hidden" aria-hidden="true" />
                </li>
              </Fragment>
            ))}
          </ul>

          <div className="lobby-actions">
            {!room.seats[0].mine && room.seats.some((s) => s.index > 0 && !s.taken) && (
              <button className="ghost-btn small-btn" onClick={takeAllDetectives}>
                Alle freien Detektive auf dieses Gerät
              </button>
            )}
            {abMode === 'wahl' && (
              <button className="ghost-btn small-btn" onClick={() => openRoles()}>
                Rollen verteilen
              </button>
            )}
          </div>

          <div className="grp-start">
            {room.host ? (
              <button className="primary big" disabled={!allTaken} onClick={() => send({ t: 'start' })}>
                {allTaken ? 'Spiel starten' : 'Warte, bis alle Plätze belegt sind'}
              </button>
            ) : (
              <p className="hint">{allTaken ? 'Gleich geht es los – der Gastgeber startet das Spiel.' : 'Warte auf weitere Mitspieler …'}</p>
            )}
            <button className="link-btn editor-link" onClick={onLeave}>
              Raum verlassen
            </button>
          </div>
        </div>

        <RolesPage
          open={rolesOpen && abMode === 'wahl'}
          members={room.seats.slice(1, room.detectiveCount + 1).map((s) => ({
            name: s.name || `Detektiv ${s.index}`,
            color: playerColor(s.index, seatNames),
            role: ab.roles[s.index] ?? null,
            editable: s.mine || room.host,
          }))}
          active={roleFor}
          onActive={setRoleFor}
          onAssign={(i, role) => send({ t: 'role', seat: i + 1, role })}
          onDice={
            room.host
              ? () => {
                  // erst alle freigeben, sonst lehnt der Server Rollen ab, die noch ein anderer hält
                  for (let i = 1; i <= room.detectiveCount; i++) send({ t: 'role', seat: i, role: null });
                  randomRoles(room.detectiveCount).forEach((role, i) => send({ t: 'role', seat: i + 1, role }));
                }
              : undefined
          }
          onClose={() => setRolesOpen(false)}
        />
      </div>
    </div>
  );
}

function SeatRow({ seat, seatNames, host, send, blocked }: { seat: SeatView; seatNames: string[]; host: boolean; send: RoomConnection['send']; blocked: boolean }) {
  const [name, setName] = useState(seat.name);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setName(seat.name);
  }, [seat.name]);
  const canEdit = seat.mine || host;
  const commit = () => {
    editing.current = false;
    if (name.trim() !== seat.name) send({ t: 'rename', seat: seat.index, name });
  };
  return (
    <li className={seat.mine ? 'seat mine' : 'seat'}>
      <span className="dot" style={{ background: playerColor(seat.index, seatNames), borderColor: seat.index === 0 ? 'var(--blut)' : undefined }} />
      {canEdit ? (
        <input
          value={name}
          maxLength={16}
          onFocus={() => (editing.current = true)}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      ) : (
        <span className="seat-name">{seat.name}</span>
      )}
      <span className="seat-status">
        {seat.mine ? 'dieses Gerät' : seat.taken ? (seat.online ? 'belegt' : 'belegt · offline') : 'frei'}
      </span>
      {seat.mine ? (
        <button className="ghost-btn small-btn" onClick={() => send({ t: 'release', seat: seat.index })}>
          Freigeben
        </button>
      ) : !seat.taken ? (
        <button className="primary small-btn" disabled={blocked} onClick={() => send({ t: 'claim', seat: seat.index, name })}>
          Übernehmen
        </button>
      ) : host ? (
        <button className="ghost-btn small-btn" onClick={() => send({ t: 'release', seat: seat.index })}>
          Rauswerfen
        </button>
      ) : (
        <span className="small-btn" />
      )}
    </li>
  );
}

// ---------- Spiel ----------

function OnlineGame({
  room,
  map,
  conn,
  onLeave,
  three,
}: {
  room: RoomView;
  map: GameMap;
  conn: RoomConnection;
  onLeave: () => void;
  three: boolean;
}) {
  const { send } = conn;
  const view = room.game!;
  const [selected, setSelected] = useState<number | null>(null);
  const [endClosed, setEndClosed] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [replay, setReplay] = useState(false);
  const [caseFile, setCaseFile] = useState(false);
  /** Einsatzleitung wählt das Feld für die Straßensperre */
  const [blockPick, setBlockPick] = useState(false);
  const running = view.status === 'running';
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
    if (running || !three) {
      setFinaleDone(false);
      return;
    }
    const t = setTimeout(() => setFinaleDone(true), 6500);
    return () => clearTimeout(t);
  }, [running, three]);
  useWakeLock(running);
  // Beendete Partie in die Ewige Tabelle dieses Geräts (jede nur einmal)
  useEffect(() => {
    if (!running) recordGame(view, map);
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  useGameSounds(view);
  const hour = useGameHour(view);

  const mySeats = room.seats.filter((s) => s.mine).map((s) => s.index);
  const myTurn = running && mySeats.includes(view.turn);
  const isSchattenDevice = mySeats.includes(0);
  const secret = isSchattenDevice || !running;

  // Zug kam vom Server zurück (oder jemand anderes ist dran) → Auswahl aufheben.
  // Die Position zählt mit: beim Sprint bleibt derselbe Detektiv am Zug.
  const activePos = view.players[view.turn]?.position;
  useEffect(() => {
    setSelected(null);
    setBlockPick(false);
  }, [view.turn, view.round, view.double, activePos]);
  // Kurzes Vibrieren, wenn dieses Gerät an die Reihe kommt
  useTurnBuzz(view, myTurn);
  // Neues Spiel (Revanche) → Endbildschirm wieder zeigen
  useEffect(() => {
    if (running) {
      setEndClosed(false);
      setReplay(false);
      setCaseFile(false);
    }
  }, [running]);

  // Ohne Verbindung keine Ziele anbieten – der Zug käme sonst nicht beim Server an
  const connected = conn.status === 'verbunden';
  const moves = myTurn && connected ? legalMoves(view, map) : [];
  const targets = [...new Set(moves.map((m) => m.to))];
  const options = selected === null ? [] : moves.filter((m) => m.to === selected);
  const lastKnown = lastKnownPosition(view);
  const lastKnownRound = lastKnown === null ? null : [...view.log].reverse().find((l) => l.revealed)!.round;
  const schattenDisplay: SchattenDisplay = secret ? 'visible' : lastKnown === null ? 'hidden' : 'ghost';
  const offline = room.seats.filter((s) => s.taken && !s.online && !s.mine).map((s) => s.index);
  const free = room.seats.filter((s) => !s.taken).map((s) => s.index);

  const blockTargets = blockPick && myTurn ? sperreTargets(view, map) : [];
  const onAbility = (action: AbilityAction) => {
    setBlockPick(false);
    send({ t: 'ability', action });
  };

  const onTap = (id: number) => {
    if (blockPick) {
      if (blockTargets.includes(id)) onAbility({ kind: 'sperre', node: id });
      return;
    }
    setSelected(targets.includes(id) && id !== selected ? id : null);
  };

  const onTicket = (ticket: MoveTicket) => {
    if (selected === null) return;
    send({ t: 'move', move: { to: selected, ticket } });
  };

  return (
    <div className="game">
      <DeskScene subtle />
      {replay && !running ? (
        <Reconstruction map={map} state={view} three={three} onClose={() => setReplay(false)} />
      ) : three ? (
        <Suspense fallback={<div className="board board-loading">Modellstadt wird aufgebaut …</div>}>
          <Board3D
            map={map}
            view={view}
            hour={hour}
            schatten={schattenDisplay}
            ghostRound={lastKnownRound}
            activeIndex={running ? view.turn : null}
            targets={blockPick ? blockTargets : targets}
            selected={selected}
            route={secret ? schattenRoute(view) : undefined}
            spotlight={lastKnown === null ? null : { node: lastKnown, key: String(lastKnownRound), show: schattenDisplay === 'ghost' }}
            paused={confirmLeave}
            onTap={onTap}
            onPhoto={setPhoto}
          >
            {running && <MoveTransition view={view} />}
            {running && <Extrablatt map={map} view={view} />}
          </Board3D>
        </Suspense>
      ) : (
        <Board
          map={map}
          view={view}
          hour={hour}
          schatten={schattenDisplay}
          ghostRound={lastKnownRound}
          activeIndex={running ? view.turn : null}
          targets={blockPick ? blockTargets : targets}
          selected={selected}
          route={secret ? schattenRoute(view) : undefined}
          recent={running}
          follow
          onTap={onTap}
        >
          {running && <MoveTransition view={view} />}
          {running && <Extrablatt map={map} view={view} />}
        </Board>
      )}
      <Sidebar
        view={view}
        city={map.city}
        hour={hour}
        secret={secret}
        selected={selected}
        options={options}
        canDouble={myTurn && canDeclareDouble(view)}
        canUndo={room.canUndo}
        ability={
          myTurn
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
        onDouble={() => send({ t: 'double' })}
        onUndo={() => send({ t: 'undo' })}
        onNewGame={() => (running ? setConfirmLeave(true) : room.host ? send({ t: 'lobby' }) : onLeave())}
        waitingFor={running && !myTurn ? view.players[view.turn].name : null}
        offline={offline}
        endLabel={room.host ? 'Revanche' : 'Raum verlassen'}
        quitLabel="Raum verlassen"
        onReplay={running ? undefined : () => setReplay(true)}
      />

      {running && free.length > 0 && (
        <div className="toast bad net seat-free">
          {free.map((i) => {
            const allowed = i === 0 ? mySeats.length === 0 : !isSchattenDevice;
            return (
              <span key={i}>
                Platz „{view.players[i].name}" ist frei{' '}
                {allowed && (
                  <button className="ghost-btn small-btn" onClick={() => send({ t: 'claim', seat: i })}>
                    Übernehmen
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {!running && !endClosed && (finaleDone || !three) && (
        <div className="overlay">
          <Newspaper
            detectivesWon={view.status === 'detectives_won'}
            round={view.round}
            buttons={
              <>
                <button
                  className="ghost-btn"
                  onClick={() => {
                    setEndClosed(true);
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
                {room.host ? (
                  <button className="primary" onClick={() => send({ t: 'lobby' })}>
                    Revanche
                  </button>
                ) : (
                  <button className="primary" onClick={onLeave}>
                    Raum verlassen
                  </button>
                )}
              </>
            }
            footer={!room.host && <div className="hint">Für eine Revanche bleibt einfach im Raum – der Gastgeber startet sie.</div>}
          >
            {view.endReason}
          </Newspaper>
        </div>
      )}

      {caseFile && !running && <CaseFile map={map} state={view} onClose={() => setCaseFile(false)} />}
      {showPhoto && photo && !running && (
        <Suspense fallback={null}>
          <CrimePhoto map={map} state={view} photo={photo} onClose={() => setShowPhoto(false)} />
        </Suspense>
      )}

      {confirmLeave && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>Raum verlassen?</h2>
            <p>Das Spiel läuft auf dem Server weiter. Mit dem Code {room.code} kommst du jederzeit zurück auf deine Plätze.</p>
            <div className="overlay-buttons">
              <button className="ghost-btn" onClick={() => setConfirmLeave(false)}>
                Weiterspielen
              </button>
              <button className="primary danger" onClick={onLeave}>
                Verlassen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
