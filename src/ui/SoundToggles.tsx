import { useState } from 'react';
import { playSound, setAtmo, setTon, useSoundSettings } from './sound';
import type { SoundName } from './sound';
import { CAN_VIBRATE, setFollow, setVibration, useComfortSettings } from './comfort';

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

/** Schalter für Ton, Hafen-Atmosphäre, Kartenschwenk und Vibration, dazu eine kleine Klangprobe. */
export function SoundToggles() {
  const s = useSoundSettings();
  const c = useComfortSettings();
  const [probe, setProbe] = useState(false);
  return (
    <div className="sound-toggles">
      <button className={s.ton ? 'switch on' : 'switch'} aria-pressed={s.ton} onClick={() => setTon(!s.ton)}>
        Ton: {s.ton ? 'an' : 'aus'}
      </button>
      <button className={s.atmo ? 'switch on' : 'switch'} aria-pressed={s.atmo} onClick={() => setAtmo(!s.atmo)}>
        Hafen-Atmosphäre: {s.atmo ? 'an' : 'aus'}
      </button>
      <button className={c.follow ? 'switch on' : 'switch'} aria-pressed={c.follow} onClick={() => setFollow(!c.follow)}>
        Karte folgt dem Zug: {c.follow ? 'an' : 'aus'}
      </button>
      {CAN_VIBRATE && (
        <button className={c.vibration ? 'switch on' : 'switch'} aria-pressed={c.vibration} onClick={() => setVibration(!c.vibration)}>
          Vibration: {c.vibration ? 'an' : 'aus'}
        </button>
      )}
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
