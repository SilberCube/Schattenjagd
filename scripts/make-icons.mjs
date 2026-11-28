// Erzeugt die App-Icons (PNG) ohne Zusatzpakete: einfacher Rasterer + PNG-Encoder.
// Aufruf: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [20, 22, 28];
const RED = [255, 46, 77];
const FOG = [90, 110, 140];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      raw.set([r, g, b, a], y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Szene in Einheitskoordinaten (0..1). Gibt Farbe [r,g,b,a] zurück.
function scene(u, v, { maskable }) {
  const s = maskable ? 0.72 : 1; // Maskable: Motiv in der sicheren Zone halten
  const x = (u - 0.5) / s + 0.5;
  const y = (v - 0.5) / s + 0.5;
  let col = [...BG, 255];
  if (!maskable) {
    // abgerundetes Quadrat
    const r = 0.2;
    const dx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0);
    const dy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0);
    if (Math.hypot(dx, dy) > r) return [0, 0, 0, 0];
  }
  // Nebelstreifen
  for (const [cy, amp] of [[0.78, 0.018], [0.86, 0.014]]) {
    const wave = cy + Math.sin(x * 14) * amp;
    if (Math.abs(y - wave) < 0.016 && x > 0.14 && x < 0.86) col = [...FOG, 255];
  }
  // Pin: Kreis + Spitze
  const cx = 0.5, cyc = 0.4, R = 0.2;
  const inCircle = Math.hypot(x - cx, y - cyc) < R;
  const tip = 0.76;
  const t = (y - cyc) / (tip - cyc);
  const halfW = R * 0.86 * (1 - t);
  const inTip = y > cyc && y < tip && Math.abs(x - cx) < halfW;
  if (inCircle || inTip) col = [...RED, 255];
  // Loch mit Fragezeichen-Ersatz: dunkler Punkt
  if (Math.hypot(x - cx, y - cyc) < 0.085) col = [...BG, 255];
  if (Math.hypot(x - cx, y - cyc) < 0.035) col = [255, 255, 255, 255];
  return col;
}

function render(size, opts) {
  const SS = 4;
  return png(size, (px, py) => {
    const acc = [0, 0, 0, 0];
    for (let i = 0; i < SS; i++)
      for (let j = 0; j < SS; j++) {
        const c = scene((px + (i + 0.5) / SS) / size, (py + (j + 0.5) / SS) / size, opts);
        const a = c[3] / 255;
        acc[0] += c[0] * a;
        acc[1] += c[1] * a;
        acc[2] += c[2] * a;
        acc[3] += a;
      }
    const n = SS * SS;
    const a = acc[3] / n;
    if (a === 0) return [0, 0, 0, 0];
    return [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], a * 255].map(Math.round);
  });
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', render(192, { maskable: false }));
writeFileSync('public/icons/icon-512.png', render(512, { maskable: false }));
writeFileSync('public/icons/maskable-512.png', render(512, { maskable: true }));
writeFileSync('public/icons/apple-touch-icon.png', render(180, { maskable: true }));
console.log('Icons geschrieben: public/icons/');
