/**
 * Automatische Grafikstufe für die Modellstadt: ruckelt es (z. B. auf einem älteren Tablet),
 * werden Schatten, Auflösung und Stadtleben schrittweise sparsamer; läuft es lange flüssig,
 * geht es wieder hoch. Am Spiel selbst ändert sich nichts.
 *
 * Stufe 2: alles · 1: etwas geringere Auflösung, kleinere Schattenkarte, halb so viele Passanten ·
 * 0: einfache Auflösung, keine Sonnenschatten, wenige Passanten, kein Miniatur-Look.
 */

export type Quality = 0 | 1 | 2;

const KEY = 'schattenjagd.grafik';
/** Messfenster in ms */
const WINDOW = 4000;
/** Darunter wird gespart (Bilder pro Sekunde) */
const LOW_FPS = 38;
/** Darüber gilt es als flüssig */
const HIGH_FPS = 55;
/** So viele flüssige Fenster hintereinander, bevor es wieder eine Stufe hoch geht */
const CLIMB = 3;
/** Nach dem Start (Shader werden übersetzt, Texturen geladen) erst einmal nicht messen */
const WARMUP = 5000;

export function loadQuality(): Quality {
  try {
    const v = Number(localStorage.getItem(KEY));
    return v === 0 || v === 1 ? v : 2;
  } catch {
    return 2;
  }
}

function storeQuality(q: Quality) {
  try {
    localStorage.setItem(KEY, String(q));
  } catch {
    // dann eben nur für diese Partie
  }
}

/** Zählt Bilder und schlägt eine neue Stufe vor (oder null, wenn alles bleibt). */
export class QualityGovernor {
  level: Quality;
  private start = -1;
  private frames = 0;
  private time = 0;
  private good = 0;
  /** Wie oft eine Stufe schon zu langsam war – danach braucht es länger (oder gar nicht mehr) zurück */
  private failed = [0, 0, 0];

  constructor(level: Quality = loadQuality(), private persist = true) {
    this.level = level;
  }

  /**
   * Ein gezeichnetes Bild melden. `dt` = Zeit seit dem letzten Bild (ms), `now` = Zeitstempel.
   * Lange Pausen (Tab im Hintergrund, Sperrbildschirm) zählen nicht.
   */
  frame(now: number, dt: number, hidden = false): Quality | null {
    if (this.start < 0) this.start = now;
    if (now - this.start < WARMUP || hidden || dt <= 0 || dt > 250) return null;
    this.frames++;
    this.time += dt;
    if (this.time < WINDOW) return null;
    const fps = (this.frames * 1000) / this.time;
    this.frames = 0;
    this.time = 0;
    if (fps < LOW_FPS && this.level > 0) {
      this.failed[this.level]++;
      this.good = 0;
      return this.set((this.level - 1) as Quality);
    }
    if (fps > HIGH_FPS && this.level < 2) {
      const next = (this.level + 1) as Quality;
      // zweimal zu langsam gewesen: in dieser Partie nicht noch einmal versuchen
      if (this.failed[next] >= 2) return null;
      if (++this.good >= CLIMB * (1 + 4 * this.failed[next])) {
        this.good = 0;
        return this.set(next);
      }
      return null;
    }
    this.good = 0;
    return null;
  }

  private set(q: Quality): Quality {
    this.level = q;
    if (this.persist) storeQuality(q);
    return q;
  }
}
