/**
 * Kartenstil „Tuschekarte“: alter Stadtplan in Sepia-Tusche auf vergilbtem Papier.
 * Das Stadtbild wird nach dem Rastern pixelweise umgefärbt (gleiche Farbe → gleiche Tusche),
 * dazu Papierkorn und dunklere Ränder. Verkehrslinien bleiben farbig (liegen als Vektor darüber).
 */

type Rgb = [number, number, number];

const INK: Rgb = [52, 36, 22];
const PAPER: Rgb = [240, 226, 192];
const WATER: Rgb = [150, 168, 160];
const EDGE: Rgb = [90, 60, 25];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function toHsl([r, g, b]: Rgb): Rgb {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
}

function toRgb([h, s, l]: Rgb): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    const u = (t + 1) % 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** Eine Farbe als Tusche: Helligkeit zwischen Tinte und Papier, ein Hauch der alten Farbe bleibt. */
export function inkTone(c: Rgb, hint = 0.3): Rgb {
  const L = Math.pow((0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255, 1.15);
  const duo = mix(INK, PAPER, L);
  const [h, s, l] = toHsl(c);
  // Wasser: graugrünes Blau, damit See, Fluss und Meer erkennbar bleiben
  if (h > 0.5 && h < 0.62 && s > 0.45 && l > 0.25 && l < 0.85) return mix(duo, WATER, 0.55);
  return mix(duo, toRgb([h, s * 0.45, 0.25 + L * 0.6]), hint);
}

const hex = (c: Rgb) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

/** Hex-Farbe (#rrggbb) als Tusche, für Vektor-Teile (Straßen, Beschriftung). */
export function inkHex(color: string, hint = 0.3): string {
  const n = parseInt(color.slice(1), 16);
  return hex(inkTone([(n >> 16) & 255, (n >> 8) & 255, n & 255], hint));
}

/** Gerastertes Stadtbild in Tusche umfärben, Papierkorn und dunkle Ränder einrechnen. */
export function inkify(img: ImageData): void {
  const { data, width, height } = img;
  const cache = new Map<number, Rgb>();
  let seed = 20261205;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const cx = width / 2;
  const cy = height / 2;
  const maxD = Math.hypot(cx, cy);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      let c = cache.get(key);
      if (!c) {
        c = inkTone([data[i], data[i + 1], data[i + 2]]);
        cache.set(key, c);
      }
      const edge = Math.max(0, (Math.hypot(x - cx, y - cy) / maxD - 0.6) / 0.4);
      const v = mix(c, EDGE, 0.4 * edge * edge);
      const g = 1 + noise() * 0.07;
      data[i] = v[0] * g;
      data[i + 1] = v[1] * g;
      data[i + 2] = v[2] * g;
    }
  }
}
