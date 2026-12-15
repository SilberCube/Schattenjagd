/**
 * Grenzen für den Spielraum-Server (reine Regeln, ohne Cloudflare – darum testbar):
 * Verbindungen je Raum und Gerät, Nachrichten je Verbindung, neue Räume je Adresse.
 */
import { isToken } from './protocol';

/** Höchstens so viele gleichzeitige Verbindungen in einem Raum (Spieler, zweite Tabs, Zuschauer). */
export const MAX_SOCKETS_PER_ROOM = 24;
/** Je Gerät bleiben höchstens so viele Verbindungen offen; ältere werden geschlossen (hängende nach Funkloch). */
export const MAX_SOCKETS_PER_TOKEN = 3;

/** Nachrichtenbremse je Verbindung: Vorrat und Nachfüllen je Sekunde. Ein Zug braucht eine Nachricht. */
export const MSG_BURST = 20;
export const MSG_PER_SEC = 2;

/** Neue Räume je Adresse (IP) und Stunde. */
export const ROOMS_PER_HOUR = 12;

export interface Bucket {
  tokens: number;
  last: number;
}

export const freshBucket = (now: number): Bucket => ({ tokens: MSG_BURST, last: now });

/** Eine Nachricht abbuchen; ok = false, wenn der Vorrat leer ist (dann bleibt er leer, bis er nachgefüllt ist). */
export function takeMessage(b: Bucket | null | undefined, now: number): { ok: boolean; bucket: Bucket } {
  const prev = b && Number.isFinite(b.tokens) && Number.isFinite(b.last) ? b : freshBucket(now);
  const tokens = Math.min(MSG_BURST, prev.tokens + (Math.max(0, now - prev.last) / 1000) * MSG_PER_SEC);
  if (tokens < 1) return { ok: false, bucket: { tokens, last: now } };
  return { ok: true, bucket: { tokens: tokens - 1, last: now } };
}

/**
 * Welche Verbindungen beim Hinzukommen einer neuen schließen? `sockets`: offene Verbindungen in
 * Reihenfolge des Öffnens mit ihrer Gerätekennung. Ergebnis: Indizes zum Schließen und ob die neue
 * Verbindung angenommen wird.
 */
export function admit(sockets: string[], token: string): { accept: boolean; close: number[] } {
  const mine = sockets.flatMap((t, i) => (t === token ? [i] : []));
  // Eigene älteste Verbindungen schließen, bis mit der neuen höchstens MAX_SOCKETS_PER_TOKEN offen sind
  const close = mine.slice(0, Math.max(0, mine.length - (MAX_SOCKETS_PER_TOKEN - 1)));
  // Raum voll: eine weitere eigene alte Verbindung macht Platz (fremde bleiben)
  if (sockets.length - close.length >= MAX_SOCKETS_PER_ROOM && close.length < mine.length) close.push(mine[close.length]);
  return { accept: sockets.length - close.length < MAX_SOCKETS_PER_ROOM, close };
}

/** Zeitpunkte der letzten Raumeröffnungen: darf noch einer dazu? (Liste wird gekürzt zurückgegeben) */
export function allowCreate(times: number[], now: number): { ok: boolean; times: number[] } {
  const recent = times.filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length >= ROOMS_PER_HOUR) return { ok: false, times: recent };
  return { ok: true, times: [...recent, now] };
}

/** Unterprotokoll für den WebSocket; die Gerätekennung reist als zweites Unterprotokoll statt in der Adresse. */
export const WS_PROTOCOL = 'schattenjagd';
const TOKEN_PREFIX = 'kennung.';
export const tokenProtocol = (token: string) => TOKEN_PREFIX + token;

/** Gerätekennung aus dem Kopf `Sec-WebSocket-Protocol` (null, wenn keine gültige dabei ist). */
export function tokenFromProtocols(header: string | null): string | null {
  for (const p of (header ?? '').split(',').map((s) => s.trim())) {
    if (p.startsWith(TOKEN_PREFIX) && isToken(p.slice(TOKEN_PREFIX.length))) return p.slice(TOKEN_PREFIX.length);
  }
  return null;
}
