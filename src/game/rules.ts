import type { Rules } from './types';

export const DEFAULT_RULES: Rules = {
  maxRounds: 22,
  revealRounds: [3, 8, 13, 18, 22],
  // Rad 12 / Tram 9: mit 10 / 8 gingen den Detektiven oft die Fahrscheine aus (Balance-Simulation, Dez. 2026)
  detectiveTickets: { rad: 12, tram: 9, metro: 4, schatten: 0, doppel: 0 },
  schattenTickets: { rad: 4, tram: 3, metro: 3, schatten: 5, doppel: 2 },
  detectiveTicketsToSchatten: true,
};

export const MIN_DETECTIVES = 1;
export const MAX_DETECTIVES = 5;
