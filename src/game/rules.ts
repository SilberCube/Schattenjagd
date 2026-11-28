import type { Rules } from './types';

export const DEFAULT_RULES: Rules = {
  maxRounds: 22,
  revealRounds: [3, 8, 13, 18, 22],
  detectiveTickets: { rad: 10, tram: 8, metro: 4, schatten: 0, doppel: 0 },
  schattenTickets: { rad: 4, tram: 3, metro: 3, schatten: 5, doppel: 2 },
  detectiveTicketsToSchatten: true,
};

export const MIN_DETECTIVES = 1;
export const MAX_DETECTIVES = 5;
