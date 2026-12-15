import type { MoveTicket, Rules, TicketType, Transport } from '../game';

export const TICKET_LABEL: Record<TicketType, string> = {
  rad: 'Rad',
  tram: 'Tram',
  metro: 'Metro',
  seilbahn: 'Seilbahn',
  schatten: 'Schatten',
  doppel: 'Doppelzug',
};

export const TICKET_COLOR: Record<TicketType, string> = {
  rad: 'var(--rad)',
  tram: 'var(--tram)',
  metro: 'var(--metro)',
  seilbahn: 'var(--seilbahn)',
  schatten: 'var(--schatten-ticket)',
  doppel: 'var(--doppel)',
};

export const TRANSPORT_COLOR: Record<Transport, string> = {
  rad: 'var(--rad)',
  tram: 'var(--tram)',
  metro: 'var(--metro)',
  seilbahn: 'var(--seilbahn)',
  faehre: 'var(--faehre)',
};

/**
 * Dieselben Farben als feste Werte – für Bilder und 3D, wo es keine CSS-Variablen gibt
 * (müssen zu --rad, --tram … in styles.css passen).
 */
export const TRANSPORT_HEX: Record<Transport, string> = {
  rad: '#3ecf6e',
  tram: '#f5a623',
  metro: '#a66cff',
  seilbahn: '#e23a6e',
  faehre: '#0b8796',
};

/** Ersetzt var(--tram) usw. in fertigem SVG-Text durch die festen Farben. */
export function resolveTransportVars(svg: string): string {
  return svg.replace(/var\(--(rad|tram|metro|seilbahn|faehre)\)/g, (_, t: Transport) => TRANSPORT_HEX[t]);
}

/** Fahrscheine, mit denen man in dieser Partie ziehen kann (ohne Metro in Felsenburg, ohne Seilbahn anderswo). */
export function moveTicketsOf(rules: Rules): MoveTicket[] {
  const has = (t: MoveTicket) => rules.detectiveTickets[t] > 0 || rules.schattenTickets[t] > 0;
  return (['rad', 'tram', 'metro', 'seilbahn', 'schatten'] as MoveTicket[]).filter((t) => t === 'rad' || t === 'tram' || t === 'schatten' || has(t));
}

export const SCHATTEN_COLOR = '#0b0c10';
export const INDIGO = '#7b00ff';
const DETECTIVE_COLORS = [INDIGO, '#4f8cff', '#ff5fa2', '#ffe14d', '#f4f4f4', '#ff6b3d'];

/** Vincent spielt immer in Neon-Indigo. */
const isVincent = (name: string | undefined) => /^vinc(ent)?$/i.test((name ?? '').trim());

/**
 * Farben aller Figuren; `names[0]` ist der Schatten. Der erste Detektiv namens „Vincent“ oder „Vinc“
 * bekommt Indigo, die übrigen die restlichen Farben der Reihe nach.
 */
export function playerColors(names: readonly string[]): string[] {
  const vinc = names.findIndex((n, i) => i > 0 && isVincent(n));
  const rest = vinc > 0 ? DETECTIVE_COLORS.filter((c) => c !== INDIGO) : DETECTIVE_COLORS;
  let k = 0;
  return names.map((_, i) => (i === 0 ? SCHATTEN_COLOR : i === vinc ? INDIGO : rest[k++ % rest.length]));
}

/** Farbe einer Figur; Index 0 ist der Schatten. `names` sind alle Spielernamen in Platzreihenfolge. */
export function playerColor(index: number, names: readonly string[]): string {
  const all = playerColors(names.length > index ? names : [...names, ...Array<string>(index + 1 - names.length).fill('')]);
  return all[index];
}

/** Weiche Trennstellen in langen Rollennamen (nur Anzeige), z. B. „Fahrkarten­kontrolle“. */
export const softRole = (s: string): string => s.replace(/(karten|satz|funk|hunde|hafen)(?=\p{Ll})/giu, '$1\u00ad');
