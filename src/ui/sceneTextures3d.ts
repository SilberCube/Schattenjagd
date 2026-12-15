/** Zeichnungen für die Szene: Haltestellenschilder, Namensschilder, Lichtflecken, Nebel, Lichthöfe, Sperrstreifen. */
import * as THREE from 'three';
import { TRANSPORT_HEX } from './theme';


/** Leinwand → Textur (sRGB, mit Mipmaps) */
function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Textur für Schrift (Schilder, Plaketten): hoch aufgelöst, damit sie nah dran scharf bleibt.
 * Verkleinert nimmt die Grafikkarte die jeweils passende Mipmap-Stufe statt zwei Stufen zu
 * mischen – das Mischen macht kleine Schrift weich.
 */
function textTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = canvasTexture(c);
  t.minFilter = THREE.LinearMipmapNearestFilter;
  return t;
}

/** Haltestellenschild wie im Stadtplan: emailliertes Nummernschild mit Linienbändern. */
export function signTexture(id: number, types: Set<string>): { tex: THREE.CanvasTexture; w: number; h: number } {
  const digits = String(id).length;
  const w = digits === 1 ? 22 : digits === 2 ? 27 : 33;
  const tram = types.has('tram');
  const metro = types.has('metro');
  const band = tram || metro ? 6 : 0;
  const h = 19 + band;
  const k = 8;
  const pad = 2;
  const c = document.createElement('canvas');
  c.width = (w + pad * 2) * k;
  c.height = (h + pad * 2) * k;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  g.translate(pad, pad);
  const r = 4.5;
  const plate = () => {
    g.beginPath();
    g.roundRect(0, 0, w, h, r);
  };
  plate();
  g.fillStyle = '#eee2c6'; // Elfenbein wie die Akte
  g.fill();
  g.save();
  plate();
  g.clip();
  if (tram) {
    g.fillStyle = TRANSPORT_HEX.tram;
    g.fillRect(0, h - band, metro ? w / 2 : w, band);
  }
  if (metro) {
    g.fillStyle = TRANSPORT_HEX.metro;
    g.fillRect(tram ? w / 2 : 0, h - band, tram ? w / 2 : w, band);
  }
  g.restore();
  plate();
  g.strokeStyle = '#2d2a26';
  g.lineWidth = 1.6;
  g.stroke();
  g.fillStyle = '#1d1b18';
  g.font = "800 13.5px 'Trebuchet MS', 'Segoe UI', sans-serif";
  g.textAlign = 'center';
  // feiner Rand in Schriftfarbe: Ziffern etwas kräftiger als der fette Schnitt allein
  g.strokeStyle = '#1d1b18';
  g.lineWidth = 0.7;
  g.lineJoin = 'round';
  g.strokeText(String(id), w / 2, 14);
  g.fillText(String(id), w / 2, 14);
  if (types.has('faehre')) {
    g.beginPath();
    g.arc(1, 1, 4.8, 0, Math.PI * 2);
    g.fillStyle = TRANSPORT_HEX.faehre;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.2;
    g.stroke();
  }
  return { tex: textTexture(c), w: w + pad * 2, h: h + pad * 2 };
}

/** Runde Plakette mit Nummer (über dem Kopf der Figur). */
export function labelTexture(text: string, fill: string, ink: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  // 256 statt 64 Pixel: nah an der Figur ist die Plakette groß auf dem Bildschirm
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.scale(4, 4);
  g.beginPath();
  g.arc(32, 32, 27, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#14161c';
  g.stroke();
  g.fillStyle = ink;
  g.font = "900 34px 'Trebuchet MS', 'Segoe UI', sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  return textTexture(c);
}

/**
 * Lichtfleck eines erreichbaren Feldes: weiß (wird mit der Spielerfarbe getönt), innen zart, zum Rand
 * hin ein heller Saum, der weich ausläuft – liest sich wie ein Lichtkegel auf dem Pflaster.
 */
export function spotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.7)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.86, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c);
}

export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,214,122,1)');
  grad.addColorStop(0.35, 'rgba(255,179,71,0.45)');
  grad.addColorStop(1, 'rgba(255,154,46,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

/** Weicher Nebelfleck (Schemen des Schattens). */
export function mistTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(70,60,72,0.55)');
  grad.addColorStop(0.5, 'rgba(90,80,92,0.25)');
  grad.addColorStop(1, 'rgba(110,100,110,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

/** Weißer Lichthof (wird in Spielerfarbe eingefärbt). */
export function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c);
}

/** Rot-weißes Absperrband (Straßensperre). */
export function stripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#ffffff' : '#c0262f';
    g.fillRect(i * 16, 0, 16, 16);
  }
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  return t;
}

