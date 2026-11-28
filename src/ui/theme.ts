import type { TicketType, Transport } from '../game';

export const TICKET_LABEL: Record<TicketType, string> = {
  rad: 'Rad',
  tram: 'Tram',
  metro: 'Metro',
  schatten: 'Schatten',
  doppel: 'Doppelzug',
};

export const TICKET_COLOR: Record<TicketType, string> = {
  rad: 'var(--rad)',
  tram: 'var(--tram)',
  metro: 'var(--metro)',
  schatten: 'var(--schatten-ticket)',
  doppel: 'var(--doppel)',
};

export const TRANSPORT_COLOR: Record<Transport, string> = {
  rad: 'var(--rad)',
  tram: 'var(--tram)',
  metro: 'var(--metro)',
  faehre: 'var(--faehre)',
};

const DETECTIVE_COLORS = ['#4f8cff', '#ff5fa2', '#ffe14d', '#f4f4f4', '#ff6b3d'];

/** Farbe einer Figur; Index 0 ist der Schatten. */
export function playerColor(index: number): string {
  return index === 0 ? '#0b0c10' : DETECTIVE_COLORS[(index - 1) % DETECTIVE_COLORS.length];
}
