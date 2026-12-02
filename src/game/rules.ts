import type { CityId, Rules } from './types';

export const DEFAULT_RULES: Rules = {
  maxRounds: 22,
  revealRounds: [3, 8, 13, 18, 22],
  // Rad 12 / Tram 9: mit 10 / 8 gingen den Detektiven oft die Fahrscheine aus (Balance-Simulation, Dez. 2026)
  detectiveTickets: { rad: 12, tram: 9, metro: 4, seilbahn: 0, schatten: 0, doppel: 0 },
  schattenTickets: { rad: 4, tram: 3, metro: 3, seilbahn: 0, schatten: 5, doppel: 2 },
  detectiveTicketsToSchatten: true,
};

/**
 * Regeln je Stadt: `base` gilt immer, `small` zusätzlich bei genau 2 Detektiven, `solo` bei genau 1.
 *
 * Kleine Runden in Nebelhafen: Mit 2 Detektiven gewann der Schatten in der Simulation ~3 von 4
 * Partien; mit den `small`-Regeln steht es etwa 50:50. Ein einzelner Detektiv liegt schon bei ~50 %
 * (der Schatten bekommt zu wenige Fahrscheine zurück) – jede Erleichterung machte es dort schlechter.
 */
interface CityRules {
  base: Partial<Rules>;
  small: Partial<Rules>;
  solo?: Partial<Rules>;
}

const CITY_RULES: Record<CityId, CityRules> = {
  nebelhafen: {
    base: {},
    small: {
      revealRounds: [3, 5, 8, 10, 13, 15, 18, 20, 22],
      detectiveTickets: { ...DEFAULT_RULES.detectiveTickets, rad: 14, tram: 11, metro: 5 },
      schattenTickets: { ...DEFAULT_RULES.schattenTickets, schatten: 3, doppel: 1 },
    },
  },
  // Kleine Insel, kurze Partie. Simulation (300 Partien, Schatten klug): 2 Det. ~57 %, 3 ~53 %, 4 ~63 %,
  // 5 ~79 %. Allein ist es schwer (~39 %) – auf 80 Feldern findet der Schatten schnell ein Versteck.
  nebelinsel: {
    base: {
      maxRounds: 14,
      revealRounds: [4, 9, 14],
      detectiveTickets: { rad: 9, tram: 6, metro: 3, seilbahn: 0, schatten: 0, doppel: 0 },
      schattenTickets: { rad: 3, tram: 2, metro: 2, seilbahn: 0, schatten: 4, doppel: 1 },
    },
    small: {
      revealRounds: [3, 5, 7, 9, 11, 13, 14],
      detectiveTickets: { rad: 10, tram: 7, metro: 3, seilbahn: 0, schatten: 0, doppel: 0 },
      schattenTickets: { rad: 3, tram: 2, metro: 2, seilbahn: 0, schatten: 3, doppel: 1 },
    },
    solo: {
      maxRounds: 16,
      revealRounds: [2, 4, 6, 8, 10, 12, 14, 16],
      detectiveTickets: { rad: 13, tram: 9, metro: 4, seilbahn: 0, schatten: 0, doppel: 0 },
      schattenTickets: { rad: 3, tram: 2, metro: 2, seilbahn: 0, schatten: 3, doppel: 1 },
    },
  },
  // Bergstadt: keine Metro, dafür die Seilbahn. Mehr Rad, weniger Tram (die Tram hält seltener). Simulation
  // (300 Partien, Schatten klug): 2 Det. ~58 %, 3 ~56 %, 4 ~71 %; allein ~49 %.
  felsenburg: {
    base: {
      detectiveTickets: { rad: 14, tram: 8, metro: 0, seilbahn: 4, schatten: 0, doppel: 0 },
      schattenTickets: { rad: 4, tram: 3, metro: 0, seilbahn: 3, schatten: 5, doppel: 2 },
    },
    small: {
      revealRounds: [3, 5, 8, 10, 13, 15, 18, 20, 22],
      detectiveTickets: { rad: 14, tram: 11, metro: 0, seilbahn: 5, schatten: 0, doppel: 0 },
      schattenTickets: { rad: 4, tram: 3, metro: 0, seilbahn: 3, schatten: 3, doppel: 1 },
    },
    solo: {
      detectiveTickets: { rad: 16, tram: 11, metro: 0, seilbahn: 5, schatten: 0, doppel: 0 },
      schattenTickets: { rad: 4, tram: 3, metro: 0, seilbahn: 3, schatten: 3, doppel: 1 },
    },
  },
};

/** Abweichungen von DEFAULT_RULES für eine Stadt und Detektivzahl. */
export function rulesFor(city: CityId, detectives: number): Partial<Rules> {
  const c = CITY_RULES[city] ?? CITY_RULES.nebelhafen;
  return { ...c.base, ...(detectives === 2 ? c.small : detectives === 1 ? (c.solo ?? {}) : {}) };
}

/** Nur die Ausgleichsregeln für kleine Runden (für den Hinweis auf der Startseite). */
export function smallGroupRules(detectives: number, city: CityId = 'nebelhafen'): Partial<Rules> {
  const c = CITY_RULES[city] ?? CITY_RULES.nebelhafen;
  if (detectives === 2) return c.small;
  if (detectives === 1) return c.solo ?? {};
  return {};
}

export const MIN_DETECTIVES = 1;
export const MAX_DETECTIVES = 5;
