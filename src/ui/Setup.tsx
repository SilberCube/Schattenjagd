import { useState } from 'react';
import { MAX_DETECTIVES, MIN_DETECTIVES, NEBELHAFEN } from '../game';
import type { GameMap } from '../game';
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
}

export function Setup({ saved, customMap, onStart, onResume, onEditor }: SetupProps) {
  const [useCustom, setUseCustom] = useState(false);
  const map = useCustom && customMap ? customMap : NEBELHAFEN;
  const [schattenName, setSchattenName] = useState('Schatten');
  const [names, setNames] = useState(['Detektiv 1', 'Detektiv 2', 'Detektiv 3']);

  const setCount = (count: number) =>
    setNames((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? `Detektiv ${i + 1}`));

  const start = () =>
    onStart({
      schattenName: schattenName.trim() || 'Schatten',
      detectiveNames: names.map((n, i) => n.trim() || `Detektiv ${i + 1}`),
    }, map);

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>SCHATTENJAGD</h1>
        <p className="subtitle">Ein Schatten. Eine Stadt. Keine Spur.</p>

        {saved && (
          <div className="resume-card">
            <div>
              <strong>Laufendes Spiel</strong>
              <div className="muted small">
                {saved.mapName !== NEBELHAFEN.name && `${saved.mapName} · `}Runde {saved.state.round} · {saved.setup.schattenName} gegen {saved.setup.detectiveNames.length}{' '}
                {saved.setup.detectiveNames.length === 1 ? 'Detektiv' : 'Detektive'} ·{' '}
                {new Date(saved.savedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
              </div>
            </div>
            <button className="primary" onClick={onResume}>
              Fortsetzen
            </button>
          </div>
        )}

        <label className="field">
          <span className="dot" style={{ background: playerColor(0), borderColor: '#ff2e4d' }} />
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
        <p className="hint">Ein Spieler kann auch mehrere Detektive steuern.</p>
        <button className="link-btn editor-link" onClick={onEditor}>
          Karten-Editor
        </button>
      </div>
    </div>
  );
}
