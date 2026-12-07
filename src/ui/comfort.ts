/**
 * Komfort am Tablet: Vibration, Karte folgt dem Zug, Vollbild.
 * Die Schalter werden auf dem Gerät gemerkt (wie Ton und Atmosphäre).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

// ---------- Einstellungen ----------

export interface ComfortSettings {
  /** Kurzes Vibrieren, wenn jemand an die Reihe kommt oder der Schatten auftaucht */
  vibration: boolean;
  /** Karte schwenkt zu Beginn eines Zuges auf die Figur am Zug */
  follow: boolean;
}
const KEY = 'schattenjagd.komfort';
let settings: ComfortSettings = load();
const listeners = new Set<() => void>();

function load(): ComfortSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<ComfortSettings>;
      return { vibration: s.vibration !== false, follow: s.follow !== false };
    }
  } catch {
    // Kein Speicher – Standard nehmen
  }
  return { vibration: true, follow: true };
}

function save(next: ComfortSettings) {
  settings = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // egal
  }
  listeners.forEach((l) => l());
}

export function setVibration(on: boolean) {
  save({ ...settings, vibration: on });
  if (on) buzz(60);
}
export function setFollow(on: boolean) {
  save({ ...settings, follow: on });
}

export function useComfortSettings(): ComfortSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings,
  );
}

// ---------- Vibration ----------

/** Kann dieses Gerät vibrieren? (iPhone/iPad: nein – dort bleibt der Schalter weg) */
export const CAN_VIBRATE = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

let busyUntil = 0;

/**
 * Vibriert, wenn das Gerät es kann und es eingeschaltet ist. Läuft gerade noch ein Muster
 * (z. B. „Schatten gesichtet“), wird es nicht vom kurzen „Du bist dran“ abgeschnitten.
 */
export function buzz(pattern: number | readonly number[]) {
  if (!CAN_VIBRATE || !settings.vibration) return;
  const now = Date.now();
  if (now < busyUntil) return;
  const list = typeof pattern === 'number' ? [pattern] : [...pattern];
  busyUntil = now + list.reduce((a, b) => a + b, 0);
  try {
    navigator.vibrate(list);
  } catch {
    // manche Browser verbieten es ohne vorherige Berührung – egal
  }
}

/** Muster: kurz = du bist dran, doppelt = Schatten gesichtet, lang = Spielende */
export const BUZZ = {
  turn: 90,
  reveal: [120, 80, 120],
  end: [250, 100, 250, 100, 400],
} as const;

// ---------- Vollbild ----------

type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

const fsDoc = () => document as FsDocument;
const fsElement = () => fsDoc().fullscreenElement ?? fsDoc().webkitFullscreenElement ?? null;

/** Kann die Seite in den Vollbildmodus? Als installierte Vollbild-App ist der Knopf überflüssig. */
export function fullscreenAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as FsElement;
  const api = typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
  return api && !window.matchMedia?.('(display-mode: fullscreen)').matches;
}

export async function toggleFullscreen() {
  try {
    if (fsElement()) {
      await (fsDoc().exitFullscreen?.() ?? fsDoc().webkitExitFullscreen?.());
    } else {
      const el = document.documentElement as FsElement;
      await (el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.());
    }
  } catch {
    // abgelehnt (z. B. ohne Berührung) – nichts tun
  }
}

/** Ist gerade Vollbild an? Aktualisiert sich auch, wenn man es mit der Zurück-Taste verlässt. */
export function useFullscreen(): boolean {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && fsElement() !== null);
  useEffect(() => {
    const update = () => setOn(fsElement() !== null);
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
    };
  }, []);
  return on;
}
