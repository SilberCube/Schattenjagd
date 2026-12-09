/**
 * Klänge für Schattenjagd – alle live mit der Web Audio API erzeugt (keine Dateien, keine Lizenzen).
 * Einstellungen (Ton, Hafen-Atmosphäre) werden auf dem Gerät gemerkt.
 */
import { useSyncExternalStore } from 'react';
import type { MoveTicket } from '../game';

export type SoundName = 'klick' | 'rad' | 'tram' | 'metro' | 'seilbahn' | 'schatten' | 'stempel' | 'papier' | 'pfiff' | 'sieg' | 'flucht';

// ---------- Einstellungen ----------

interface Settings {
  ton: boolean;
  atmo: boolean;
}
const KEY = 'schattenjagd-ton';
let settings: Settings = load();
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      return { ton: s.ton !== false, atmo: s.atmo === true };
    }
  } catch {
    // Kein Speicher (privater Modus) – Standard nehmen
  }
  return { ton: true, atmo: false };
}

function save(next: Settings) {
  settings = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // egal
  }
  listeners.forEach((l) => l());
  updateAmbience();
}

export function setTon(on: boolean) {
  save({ ...settings, ton: on });
  if (on) playSound('klick', 0.8);
}
export function setAtmo(on: boolean) {
  save({ ...settings, atmo: on });
}

export function useSoundSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings,
  );
}

// ---------- Audio-Grundlagen ----------

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// Browser erlauben Ton erst nach einer Berührung – beim ersten Tippen freischalten.
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (!settings.ton && !settings.atmo) return;
    audio();
    updateAmbience();
    window.removeEventListener('pointerdown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
}

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  freqEnd?: number;
  dest?: AudioNode;
}

/** Ton mit schnellem Anschlag und exponentiellem Ausklingen. */
function tone(c: AudioContext, freq: number, at: number, dur: number, o: ToneOpts = {}) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, at);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, at + dur);
  const vol = o.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + (o.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(o.dest ?? master!);
  osc.start(at);
  osc.stop(at + dur + 0.05);
  return osc;
}

interface NoiseOpts {
  filter?: BiquadFilterType;
  freq?: number;
  q?: number;
  vol?: number;
  attack?: number;
  dest?: AudioNode;
}

/** Gefiltertes Rauschen (Klicks, Papier, Dampf). */
function noise(c: AudioContext, at: number, dur: number, o: NoiseOpts = {}) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = o.filter ?? 'bandpass';
  f.frequency.value = o.freq ?? 1000;
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, at + (o.attack ?? 0.003));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(o.dest ?? master!);
  src.start(at, Math.random());
  src.stop(at + dur + 0.05);
  return f;
}

/** Bus mit eigener Lautstärke für einen Klang. */
function bus(c: AudioContext, vol: number): GainNode {
  const g = c.createGain();
  g.gain.value = vol;
  g.connect(master!);
  return g;
}

// ---------- Die Klänge ----------

const SOUNDS: Record<SoundName, (c: AudioContext, t: number, out: GainNode) => void> = {
  // Schreibmaschine: zwei, drei harte Anschläge
  klick(c, t, out) {
    [0, 0.07, 0.15].forEach((d, i) => {
      noise(c, t + d, 0.035, { filter: 'highpass', freq: 2200, vol: 0.5 - i * 0.1, dest: out });
      tone(c, 1700 + i * 90, t + d, 0.03, { type: 'square', vol: 0.05, dest: out });
    });
  },
  // Fahrradklingel: schnelles, helles „Rrring-rring“ (Klöppel schlägt viele Male)
  rad(c, t, out) {
    const burst = (start: number, hits: number) => {
      for (let i = 0; i < hits; i++) {
        const at = start + i * 0.042;
        for (const [f, v] of [[3950, 0.16], [5930, 0.08], [8100, 0.03]] as const) tone(c, f + (i % 2) * 40, at, 0.22, { vol: v, dest: out });
        noise(c, at, 0.012, { filter: 'highpass', freq: 6000, vol: 0.08, dest: out });
      }
    };
    burst(t, 9);
    burst(t + 0.5, 6);
  },
  // Straßenbahn: tiefe, schwere Glocke „Dang … Dang“, dann Schienenstöße
  tram(c, t, out) {
    for (const d of [0, 0.5]) {
      for (const [f, v] of [[587, 0.3], [1174, 0.12], [1530, 0.1], [2349, 0.04]] as const) tone(c, f, t + d, 1.8, { vol: v, dest: out });
      tone(c, 293, t + d, 0.5, { type: 'triangle', vol: 0.12, dest: out });
    }
    for (const d of [1.1, 1.24, 1.75, 1.89]) {
      noise(c, t + d, 0.08, { filter: 'lowpass', freq: 700, vol: 0.35, dest: out });
      tone(c, 90, t + d, 0.09, { freqEnd: 60, vol: 0.25, dest: out });
    }
  },
  // U-Bahn: Türgong (drei Töne), dann das hochlaufende Surren des Elektromotors
  metro(c, t, out) {
    for (const [d, f] of [[0, 784], [0.28, 659], [0.56, 523]] as const) {
      tone(c, f, t + d, 0.9, { type: 'triangle', vol: 0.2, dest: out });
      tone(c, f * 2, t + d, 0.5, { vol: 0.04, dest: out });
    }
    const start = t + 1.1;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 4;
    bp.frequency.setValueAtTime(260, start);
    bp.frequency.exponentialRampToValueAtTime(1300, start + 1.6);
    bp.connect(out);
    for (const [mul, v] of [[1, 0.22], [2, 0.1], [3, 0.05]] as const) {
      const osc = tone(c, 130 * mul, start, 1.9, { type: 'sawtooth', vol: v, attack: 0.25, dest: bp });
      osc.frequency.exponentialRampToValueAtTime(560 * mul, start + 1.7);
    }
    noise(c, start, 1.8, { filter: 'lowpass', freq: 300, vol: 0.18, attack: 0.4, dest: out });
  },
  // Seilbahn: heller Zweiklang an der Station, dann das Summen des Seils mit Rollengeratter
  seilbahn(c, t, out) {
    for (const [d, f] of [[0, 988], [0.32, 740]] as const) {
      tone(c, f, t + d, 1.1, { type: 'triangle', vol: 0.18, dest: out });
      tone(c, f * 3, t + d, 0.4, { vol: 0.03, dest: out });
    }
    const start = t + 0.9;
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.value = 6;
    lfo.connect(depth);
    for (const [f, v] of [[110, 0.14], [220, 0.06]] as const) {
      const osc = tone(c, f, start, 1.9, { type: 'sawtooth', vol: v, attack: 0.3, dest: out });
      depth.connect(osc.frequency);
    }
    lfo.start(start);
    lfo.stop(start + 2);
    for (const d of [0.25, 0.95, 1.65]) noise(c, start + d, 0.06, { filter: 'bandpass', freq: 1800, vol: 0.12, dest: out });
  },
  // Schattenticket: dunkles, gedämpftes Nebelhorn (verrät kein Verkehrsmittel)
  schatten(c, t, out) {
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.connect(out);
    tone(c, 98, t, 1.5, { type: 'sawtooth', vol: 0.22, attack: 0.35, dest: lp });
    tone(c, 146.8, t, 1.5, { type: 'sawtooth', vol: 0.12, attack: 0.35, dest: lp });
    noise(c, t, 1.2, { filter: 'lowpass', freq: 600, vol: 0.06, attack: 0.4, dest: out });
  },
  // Stempel auf Papier
  stempel(c, t, out) {
    tone(c, 150, t, 0.16, { freqEnd: 45, vol: 0.6, dest: out });
    noise(c, t, 0.07, { filter: 'lowpass', freq: 1400, vol: 0.45, dest: out });
  },
  // Papier/Umschlag: mehrere kurze Raschler
  papier(c, t, out) {
    for (let i = 0; i < 6; i++) noise(c, t + i * 0.06 + Math.random() * 0.03, 0.09, { freq: 2500 + Math.random() * 2500, q: 0.7, vol: 0.18, dest: out });
  },
  // Trillerpfeife der Polizei (zwei schwebende Töne mit Triller)
  pfiff(c, t, out) {
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 28;
    depth.gain.value = 110;
    lfo.connect(depth);
    for (const f of [2750, 2915]) {
      const osc = tone(c, f, t, 0.75, { vol: 0.09, attack: 0.03, dest: out });
      depth.connect(osc.frequency);
    }
    lfo.start(t);
    lfo.stop(t + 0.8);
  },
  // Detektive gewinnen: langer Pfiff, dann Glocke
  sieg(c, t, out) {
    SOUNDS.pfiff(c, t, out);
    SOUNDS.pfiff(c, t + 0.85, out);
    for (const [d, f] of [[1.8, 784], [2.0, 1046], [2.2, 1318]] as const) tone(c, f, t + d, 1.2, { type: 'triangle', vol: 0.16, dest: out });
  },
  // Schatten entkommt: langes Nebelhorn in der Ferne
  flucht(c, t, out) {
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 330;
    lp.connect(out);
    tone(c, 73.4, t, 2.6, { type: 'sawtooth', vol: 0.3, attack: 0.6, dest: lp });
    tone(c, 110, t, 2.6, { type: 'sawtooth', vol: 0.16, attack: 0.6, dest: lp });
    noise(c, t, 2.4, { filter: 'lowpass', freq: 500, vol: 0.05, attack: 0.8, dest: out });
  },
};

/** Klang abspielen (sofern Ton an). `delay` in Sekunden. */
export function playSound(name: SoundName, vol = 1, delay = 0) {
  if (!settings.ton) return;
  const c = audio();
  if (!c) return;
  try {
    SOUNDS[name](c, c.currentTime + 0.01 + delay, bus(c, vol));
  } catch {
    // Ton ist Beiwerk – nie das Spiel stören
  }
}

/** Klang zum Fahrschein eines Zugs. */
export function playTicket(ticket: MoveTicket, vol = 1, delay = 0) {
  playSound(ticket, vol, delay);
}

// ---------- Hafen-Atmosphäre ----------

/**
 * Mischung der Stadtgeräusche (je 0–1). Im Stadtplan: nur Wellen am Kai. In der Modellstadt
 * setzt die Szene die Mischung nach dem, was die Kamera gerade zeigt (Wasser, Berg, Abstand).
 */
export interface CityMix {
  waves: number;
  wind: number;
  gulls: number;
}
const HARBOUR: CityMix = { waves: 1, wind: 0, gulls: 0 };
let mix: CityMix = HARBOUR;

let ambience: { stop: () => void; apply: (m: CityMix) => void } | null = null;

/** Stadtgeräusche nach Kameraposition mischen (null = zurück zur Hafen-Atmosphäre des Stadtplans). */
export function setCityMix(next: CityMix | null) {
  mix = next ?? HARBOUR;
  ambience?.apply(mix);
}

/** Leises Bimmeln einer Straßenbahn in der Nähe – hell und kurz, anders als der Tram-Fahrschein. */
export function cityBell(vol: number) {
  if (!settings.atmo || !ambience || vol < 0.03) return;
  const c = audio();
  if (!c || c.state !== 'running') return;
  try {
    const out = bus(c, Math.min(0.35, vol));
    const t = c.currentTime + 0.02;
    for (const d of [0, 0.16]) {
      tone(c, 1568, t + d, 0.5, { vol: 0.12, dest: out });
      tone(c, 2349, t + d, 0.3, { vol: 0.04, dest: out });
    }
  } catch {
    // Ton ist Beiwerk
  }
}

function updateAmbience() {
  const want = settings.atmo;
  if (want && !ambience) {
    const c = audio();
    if (!c) return;
    if (c.state !== 'running') {
      // Erst nach dem ersten Tippen erlaubt der Browser Ton
      c.resume().then(() => c.state === 'running' && updateAmbience(), () => {});
      return;
    }
    ambience = startAmbience(c);
  } else if (!want && ambience) {
    ambience.stop();
    ambience = null;
  }
}

/** Leises Wellenrauschen am Kai, ab und zu ein fernes Nebelhorn; in der Modellstadt auch Wind und Möwen. */
function startAmbience(c: AudioContext): { stop: () => void; apply: (m: CityMix) => void } {
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, c.currentTime);
  out.gain.exponentialRampToValueAtTime(0.5, c.currentTime + 3);
  out.connect(master!);

  // Braunes Rauschen als Wellen
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  const waves = c.createGain();
  waves.gain.value = 0.12;
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  lfo.frequency.value = 0.13;
  lfoGain.gain.value = 0.07;
  lfo.connect(lfoGain).connect(waves.gain);
  // eigener Regler davor: die Szene blendet die Wellen je nach Nähe zum Wasser
  const wavesMix = c.createGain();
  src.connect(lp).connect(waves).connect(wavesMix).connect(out);
  src.start();
  lfo.start();

  // Wind am Berg: helleres Rauschen, das langsam an- und abschwillt
  const windSrc = c.createBufferSource();
  windSrc.buffer = noiseBuf;
  windSrc.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 520;
  bp.Q.value = 0.6;
  const windGain = c.createGain();
  windGain.gain.value = 0.05;
  const gust = c.createOscillator();
  const gustDepth = c.createGain();
  gust.frequency.value = 0.07;
  gustDepth.gain.value = 0.035;
  gust.connect(gustDepth).connect(windGain.gain);
  const sweep = c.createOscillator();
  const sweepDepth = c.createGain();
  sweep.frequency.value = 0.05;
  sweepDepth.gain.value = 180;
  sweep.connect(sweepDepth).connect(bp.frequency);
  const windMix = c.createGain();
  windSrc.connect(bp).connect(windGain).connect(windMix).connect(out);
  windSrc.start();
  gust.start();
  sweep.start();

  const apply = (m: CityMix) => {
    const now = c.currentTime;
    wavesMix.gain.setTargetAtTime(m.waves, now, 0.8);
    windMix.gain.setTargetAtTime(m.wind, now, 0.8);
  };
  apply(mix);

  // Möwen: ab und zu zwei, drei Rufe, wenn die Kamera am Wasser ist
  let gullTimer: ReturnType<typeof setTimeout>;
  const gull = () => {
    if (mix.gulls > 0.05 && Math.random() < mix.gulls) {
      const g = bus(c, 0.1 * mix.gulls);
      const t = c.currentTime + 0.05;
      const calls = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < calls; i++) {
        const at = t + i * 0.32;
        const f = 1150 + Math.random() * 250;
        tone(c, f, at, 0.26, { type: 'triangle', vol: 0.18, attack: 0.02, freqEnd: f * 0.62, dest: g });
        tone(c, f * 2.02, at, 0.18, { vol: 0.03, attack: 0.02, freqEnd: f * 1.3, dest: g });
      }
    }
    gullTimer = setTimeout(gull, 3500 + Math.random() * 6000);
  };
  gullTimer = setTimeout(gull, 2500);

  let timer: ReturnType<typeof setTimeout>;
  const horn = () => {
    if (settings.ton) SOUNDS.flucht(c, c.currentTime + 0.05, bus(c, 0.18));
    timer = setTimeout(horn, 45000 + Math.random() * 40000);
  };
  timer = setTimeout(horn, 12000);

  return {
    apply,
    stop() {
      clearTimeout(timer);
      clearTimeout(gullTimer);
      out.gain.setTargetAtTime(0.0001, c.currentTime, 0.6);
      setTimeout(() => {
        src.stop();
        lfo.stop();
        windSrc.stop();
        gust.stop();
        sweep.stop();
        out.disconnect();
      }, 2500);
    },
  };
}
