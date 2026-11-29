import { useState } from 'react';
import { MAX_DETECTIVES, MIN_DETECTIVES, NEBELHAFEN, mapDataOf } from '../game';
import type { GameMap } from '../game';
import { ONLINE_AVAILABLE, createRoom, lastRoom } from '../online/client';
import { CODE_ALPHABET, CODE_LENGTH, isRoomCode } from '../online/protocol';
import type { SavedGame } from './savegame';
import { playerColor } from './theme';

export interface SetupResult {
  schattenName: string;
  detectiveNames: string[];
}

interface SetupProps {
  saved: SavedGame | null;
  /** Im Karten-Editor übernommene Karte (falls vorhanden). */
  customMap: GameMap | null;
  onStart: (r: SetupResult, map: GameMap) => void;
  onResume: () => void;
  onEditor: () => void;
  /** Online-Raum betreten (nach Eröffnen oder Beitreten). */
  onOnline: (code: string) => void;
}

type Mode = 'lokal' | 'online';

export function Setup({ saved, customMap, onStart, onResume, onEditor, onOnline }: SetupProps) {
  const [mode, setMode] = useState<Mode>('lokal');
  const [useCustom, setUseCustom] = useState(false);
  const map = useCustom && customMap ? customMap : NEBELHAFEN;
  const [schattenName, setSchattenName] = useState('Schatten');
  const [names, setNames] = useState(['Detektiv 1', 'Detektiv 2', 'Detektiv 3']);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const previousRoom = lastRoom();

  const setCount = (count: number) =>
    setNames((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? `Detektiv ${i + 1}`));

  const start = () =>
    onStart(
      {
        schattenName: schattenName.trim() || 'Schatten',
        detectiveNames: names.map((n, i) => n.trim() || `Detektiv ${i + 1}`),
      },
      map,
    );

  const create = async () => {
    setBusy(true);
    setOnlineError(null);
    try {
      onOnline(await createRoom(mapDataOf(map), map.name));
    } catch (e) {
      setOnlineError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cleanCode = (s: string) =>
    s
      .toUpperCase()
      .split('')
      .filter((c) => CODE_ALPHABET.includes(c))
      .join('')
      .slice(0, CODE_LENGTH);

  return (
    <div className="setup">
      <div className="setup-card">
        <div className="stamp cover">Streng geheim</div>
        <div className="file-no">Akte Nr. 0417 · Polizei Nebelhafen</div>
        <h1>Schattenjagd</h1>
        <p className="subtitle">Ein Schatten. Eine Stadt. Keine Spur.</p>

        <div className="mode-tabs">
          <button className={mode === 'lokal' ? 'tool-chip active' : 'tool-chip'} onClick={() => setMode('lokal')}>
            An einem Gerät
          </button>
          <button className={mode === 'online' ? 'tool-chip active' : 'tool-chip'} onClick={() => setMode('online')}>
            Online &amp; Hybrid
          </button>
        </div>

        {customMap && (
          <div className="count-row">
            <span>Karte</span>
            <button className={!useCustom ? 'chip wide active' : 'chip wide'} onClick={() => setUseCustom(false)}>
              Nebelhafen
            </button>
            <button className={useCustom ? 'chip wide active' : 'chip wide'} onClick={() => setUseCustom(true)}>
              Eigene Karte
            </button>
          </div>
        )}

        {mode === 'lokal' ? (
          <>
            {saved && (
              <div className="resume-card">
                <div>
                  <strong>Laufendes Spiel</strong>
                  <div className="muted small">
                    {saved.mapName !== NEBELHAFEN.name && `${saved.mapName} · `}Runde {saved.state.round} · {saved.setup.schattenName} gegen{' '}
                    {saved.setup.detectiveNames.length} {saved.setup.detectiveNames.length === 1 ? 'Detektiv' : 'Detektive'} ·{' '}
                    {new Date(saved.savedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
                  </div>
                </div>
                <button className="primary" onClick={onResume}>
                  Fortsetzen
                </button>
              </div>
            )}

            <label className="field">
              <span className="dot" style={{ background: playerColor(0), borderColor: 'var(--blut)' }} />
              <span className="field-label">Schatten</span>
              <input value={schattenName} onChange={(e) => setSchattenName(e.target.value)} maxLength={16} />
            </label>

            <div className="count-row">
              <span>Detektive</span>
              {Array.from({ length: MAX_DETECTIVES - MIN_DETECTIVES + 1 }, (_, i) => i + MIN_DETECTIVES).map((n) => (
                <button key={n} className={n === names.length ? 'chip active' : 'chip'} onClick={() => setCount(n)}>
                  {n}
                </button>
              ))}
            </div>

            {names.map((name, i) => (
              <label className="field" key={i}>
                <span className="dot" style={{ background: playerColor(i + 1) }} />
                <span className="field-label">{i + 1}</span>
                <input
                  value={name}
                  maxLength={16}
                  onChange={(e) => setNames((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))}
                />
              </label>
            ))}

            <button className={saved ? 'ghost-btn big' : 'primary big'} onClick={start}>
              {saved ? 'Neues Spiel starten' : 'Spiel starten'}
            </button>
            {saved && <p className="hint">Ein neues Spiel überschreibt den gespeicherten Spielstand.</p>}
            <p className="hint">Alle spielen am selben Tablet. Ein Spieler kann auch mehrere Detektive steuern.</p>
          </>
        ) : !ONLINE_AVAILABLE ? (
          <p className="hint left">
            Für den Online-Modus ist hier noch kein Server eingerichtet (siehe README, Abschnitt „Online-Modus").
          </p>
        ) : (
          <>
            {previousRoom && (
              <div className="resume-card">
                <div>
                  <strong>Online-Raum {previousRoom}</strong>
                  <div className="muted small">Zurück auf deine Plätze</div>
                </div>
                <button className="primary" onClick={() => onOnline(previousRoom)}>
                  Fortsetzen
                </button>
              </div>
            )}
            <button className="primary big" disabled={busy} onClick={create}>
              {busy ? 'Eröffne Raum …' : 'Online-Spiel eröffnen'}
            </button>
            <div className="join-row">
              <input
                value={joinCode}
                placeholder="Code"
                aria-label="Raum-Code"
                autoCapitalize="characters"
                autoComplete="off"
                onChange={(e) => setJoinCode(cleanCode(e.target.value))}
                onKeyDown={(e) => e.key === 'Enter' && isRoomCode(joinCode) && onOnline(joinCode)}
              />
              <button className="ghost-btn" disabled={!isRoomCode(joinCode)} onClick={() => onOnline(joinCode)}>
                Beitreten
              </button>
            </div>
            {onlineError && <p className="hint warn">{onlineError}</p>}
            <p className="hint left">
              <strong>Online:</strong> Jeder spielt am eigenen Handy, Tablet oder PC.
              <br />
              <strong>Hybrid:</strong> Die Detektive spielen gemeinsam am Tablet, der Schatten geheim am eigenen Handy – kein
              Weiterreichen mehr.
            </p>
          </>
        )}

        <button className="link-btn editor-link" onClick={onEditor}>
          Karten-Editor
        </button>
      </div>
    </div>
  );
}
