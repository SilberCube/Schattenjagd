import type { Rules } from './types';

export const DEFAULT_RULES: Rules = {
  maxRounds: 22,
  revealRounds: [3, 8, 13, 18, 22],
  // Rad 12 / Tram 9: mit 10 / 8 gingen den Detektiven oft die Fahrscheine aus (Balance-Simulation, Dez. 2026)
  detectiveTickets: { rad: 12, tram: 9, metro: 4, schatten: 0, doppel: 0 },
  schattenTickets: { rad: 4, tram: 3, metro: 3, schatten: 5, doppel: 2 },
  detectiveTicketsToSchatten: true,
};

/**
 * Ausgleich für kleine Runden. Mit 2 Detektiven gewann der Schatten in der Simulation ~3 von 4
 * Partien; mit diesen Regeln steht es etwa 50:50. Ein einzelner Detektiv liegt schon bei ~50 %
 * (der Schatten bekommt zu wenige Fahrscheine zurück) – jede Erleichterung machte es dort schlechter.
 */
export function smallGroupRules(detectives: number): Partial<Rules> {
  if (detectives !== 2) return {};
  return {
    revealRounds: [3, 5, 8, 10, 13, 15, 18, 20, 22],
    detectiveTickets: { ...DEFAULT_RULES.detectiveTickets, rad: 14, tram: 11, metro: 5 },
    schattenTickets: { ...DEFAULT_RULES.schattenTickets, schatten: 3, doppel: 1 },
  };
}

export const MIN_DETECTIVES = 1;
export const MAX_DETECTIVES = 5;
