import { useState } from 'react';
import { MAX_DETECTIVES, MIN_DETECTIVES } from '../game';
import { playerColor } from './theme';

export interface SetupResult {
  schattenName: string;
  detectiveNames: string[];
}

export function Setup({ onStart }: { onStart: (r: SetupResult) => void }) {
  const [schattenName, setSchattenName] = useState('Schatten');
  const [names, setNames] = useState(['Detektiv 1', 'Detektiv 2', 'Detektiv 3']);

  const setCount = (count: number) =>
    setNames((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? `Detektiv ${i + 1}`));

  const start = () =>
    onStart({
      schattenName: schattenName.trim() || 'Schatten',
      detectiveNames: names.map((n, i) => n.trim() || `Detektiv ${i + 1}`),
    });

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>SCHATTENJAGD</h1>
        <p className="subtitle">Ein Schatten. Eine Stadt. Keine Spur.</p>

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

        <button className="primary big" onClick={start}>
          Spiel starten
        </button>
        <p className="hint">Ein Spieler kann auch mehrere Detektive steuern.</p>
      </div>
    </div>
  );
}
