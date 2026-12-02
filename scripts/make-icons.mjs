// Erzeugt Logo und App-Icons aus einer gemeinsamen SVG-Vorlage („Lupe im Nebel“).
// Aufruf: npm run icons
// PNGs entstehen mit sharp (kommt über wrangler mit, kein eigenes Paket nötig).
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const HOLZ = '#3a2a1e';
const PAPIER = '#eee2c6';
const TINTE = '#2a2018';
const BLUT = '#9b1c1c';
const MESSING = '#c9963a';
const GRIFF = '#6f4a2a';

// Motiv in einem 160er-Raster: Lupe mit Schattengestalt, Nebel zieht durchs Glas.
const motiv = `
  <defs><clipPath id="glas"><circle cx="66" cy="66" r="42"/></clipPath></defs>
  <line x1="100" y1="100" x2="136" y2="136" stroke="${GRIFF}" stroke-width="15" stroke-linecap="round"/>
  <line x1="98" y1="98" x2="108" y2="108" stroke="${MESSING}" stroke-width="17"/>
  <circle cx="66" cy="66" r="42" fill="${PAPIER}"/>
  <g clip-path="url(#glas)">
    <g fill="${TINTE}" transform="translate(66,70) scale(0.95)">
      <path d="M-30 -8 Q0 -17 30 -8 Q0 -1 -30 -8Z"/>
      <path d="M-18 -11 L-15 -31 Q-6 -35 0 -31 Q6 -35 15 -31 L18 -11Z"/>
      <path d="M-12 -5 L12 -5 L10 9 Q0 15 -10 9Z"/>
      <path d="M-36 40 L-22 10 L-7 15 L0 27 L7 15 L22 10 L36 40Z"/>
    </g>
    <circle cx="61" cy="65" r="2.2" fill="${BLUT}"/>
    <circle cx="71" cy="65" r="2.2" fill="${BLUT}"/>
    <g fill="none" stroke="${PAPIER}" stroke-width="4" stroke-linecap="round">
      <path d="M20 92 Q40 86 60 92 T100 92 T120 92"/>
      <path d="M14 102 Q34 96 54 102 T94 102 T120 102"/>
    </g>
  </g>
  <circle cx="66" cy="66" r="42" fill="none" stroke="${MESSING}" stroke-width="7"/>`;

const maserung = `
  <g fill="none" stroke="#ffffff0a" stroke-width="1.5">
    <path d="M0 28 Q80 22 160 30"/><path d="M0 74 Q80 68 160 78"/><path d="M0 122 Q80 116 160 126"/>
  </g>`;

/**
 * @param {object} o
 * @param {boolean} o.rund  abgerundete Kachel (Favicon/Android) statt randlos (maskable/iOS)
 * @param {number} o.scale  Motivgröße; maskable braucht Platz für die sichere Zone
 */
function svg({ rund, scale }) {
  const verschub = 80 - 80 * scale; // um die Mitte skalieren (Lupe + Griff sind etwa mittig)
  const kachel = rund
    ? `<rect width="160" height="160" rx="34" fill="${HOLZ}"/>`
    : `<rect width="160" height="160" fill="${HOLZ}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
  ${kachel}${maserung}
  <g transform="translate(${verschub} ${verschub}) scale(${scale})">${motiv}
  </g>
</svg>
`;
}

const png = (s, size) => sharp(Buffer.from(s), { density: 72 * (size / 160) * 2 }).resize(size, size).png().toBuffer();

const kachel = svg({ rund: true, scale: 1 });
const randlos = svg({ rund: false, scale: 0.86 });
const maskable = svg({ rund: false, scale: 0.7 });

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/logo.svg', kachel);
writeFileSync('public/icons/icon-192.png', await png(kachel, 192));
writeFileSync('public/icons/icon-512.png', await png(kachel, 512));
writeFileSync('public/icons/maskable-512.png', await png(maskable, 512));
writeFileSync('public/icons/apple-touch-icon.png', await png(randlos, 180));
console.log('Logo und Icons geschrieben: public/icons/');
