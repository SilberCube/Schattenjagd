import { useState } from 'react';
import { playSound, setAtmo, setTon, useSoundSettings } from './sound';
import type { SoundName } from './sound';

const PREVIEW: [SoundName, string][] = [
  ['rad', 'Rad'],
  ['tram', 'Tram'],
  ['metro', 'Metro'],
  ['seilbahn', 'Seilbahn'],
  ['schatten', 'Schatten'],
  ['pfiff', 'Gesichtet'],
  ['sieg', 'Gefasst'],
  ['flucht', 'Entkommen'],
];

/** Schalter für Ton und Hafen-Atmosphäre, dazu eine kleine Klangprobe. */
export function SoundToggles() {
  const s = useSoundSettings();
  const [probe, setProbe] = useState(false);
  return (
    <div className="sound-toggles">
      <button className={s.ton ? 'switch on' : 'switch'} aria-pressed={s.ton} onClick={() => setTon(!s.ton)}>
        Ton: {s.ton ? 'an' : 'aus'}
      </button>
      <button className={s.atmo ? 'switch on' : 'switch'} aria-pressed={s.atmo} onClick={() => setAtmo(!s.atmo)}>
        Hafen-Atmosphäre: {s.atmo ? 'an' : 'aus'}
      </button>
      {s.ton && (
        <button className="link-btn probe-link" aria-expanded={probe} onClick={() => setProbe(!probe)}>
          {probe ? 'Klangprobe schließen' : 'Klänge probehören'}
        </button>
      )}
      {s.ton && probe && (
        <div className="probe">
          {PREVIEW.map(([name, label]) => (
            <button key={name} className="switch on" onClick={() => playSound(name)}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
