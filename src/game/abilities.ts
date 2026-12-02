/**
 * Spezialfähigkeiten (vor dem Spiel einschaltbar). Jeder Detektiv hat eine Fähigkeit,
 * der Schatten „Falsche Zeugen". Jede Fähigkeit wirkt genau einmal im Spiel und wird
 * im eigenen Zug vor dem Ziehen eingesetzt.
 */
import { hopsBetween } from './graph';
import { districtOf } from './places';
import { shuffle } from './rng';
import type { Ability, AbilityAction, AbilityState, DetectiveAbility, GameMap, GameState, Transport } from './types';

export const DETECTIVE_ABILITIES: DetectiveAbility[] = ['sperre', 'sprint', 'ortung', 'witterung', 'kontrolle', 'hafen'];

/** Name der Abteilung und der Fähigkeit, mit kurzer Erklärung. */
export const ABILITY_INFO: Record<Ability, { role: string; name: string; text: string }> = {
  sperre: { role: 'Einsatzleitung', name: 'Straßensperre', text: 'Sperrt ein Nachbarfeld für 2 Runden – der Schatten kommt dort nicht durch.' },
  sprint: { role: 'Streife', name: 'Sprint', text: 'Nach dem Zug sofort noch ein zweiter Zug.' },
  ortung: { role: 'Funkzentrale', name: 'Ortung', text: 'Verrät, in welchem Viertel der Schatten gerade ist.' },
  witterung: { role: 'Hundestaffel', name: 'Witterung', text: 'Verrät, ob der Schatten höchstens 2 Felder entfernt ist.' },
  kontrolle: { role: 'Fahrkartenkontrolle', name: 'Kontrolle', text: 'Beim nächsten Schattenticket wird aufgedeckt, womit er wirklich fuhr.' },
  hafen: { role: 'Hafenpolizei', name: 'Fähre', text: 'Darf in diesem Zug einmal die Fähre nehmen (kostenlos).' },
  zeugen: { role: 'Schatten', name: 'Falsche Zeugen', text: 'Verschiebt das nächste Auftauchen um 1 oder 2 Runden.' },
};

const TRANSPORT_NAME: Record<Transport, string> = { rad: 'Rad', tram: 'Tram', metro: 'Metro', seilbahn: 'Seilbahn', faehre: 'Fähre' };

/** Startzustand. `roles` je Detektiv, oder „random" für eine zufällige Verteilung. */
export function createAbilities(count: number, roles: DetectiveAbility[] | 'random', rng: () => number): AbilityState {
  const picked = roles === 'random' ? shuffle(rng, DETECTIVE_ABILITIES).slice(0, count) : roles.slice(0, count);
  if (picked.length !== count || new Set(picked).size !== count || picked.some((r) => !DETECTIVE_ABILITIES.includes(r))) {
    throw new Error('Jeder Detektiv braucht eine eigene Fähigkeit.');
  }
  return {
    roles: ['zeugen', ...picked],
    used: Array.from({ length: count + 1 }, () => false),
    blocks: [],
    sprint: false,
    ferry: false,
    control: false,
    notes: [],
  };
}

/** Fähigkeit des Spielers – oder null, wenn ausgeschaltet. */
export function abilityOf(s: GameState, idx: number): Ability | null {
  return s.abilities?.roles[idx] ?? null;
}

/** Felder, die der Schatten bei seinem nächsten Zug nicht betreten darf. */
export function activeBlocks(s: GameState): number[] {
  return (s.abilities?.blocks ?? []).filter((b) => b.until > s.round).map((b) => b.node);
}

/** Vor dem eigentlichen Zug: hat der Spieler am Zug noch eine Fähigkeit, die jetzt geht? */
export function canUseAbility(s: GameState): boolean {
  const a = s.abilities;
  if (!a || s.status !== 'running' || a.used[s.turn]) return false;
  if (s.turn === 0) return zeugenTargets(s).length > 0;
  // Während eines Sprints (2. Zug) nichts weiteres
  return !a.sprint && !a.ferry;
}

/** Nächstes Auftauchen, das der Schatten noch verschieben kann (oder null). */
export function nextReveal(s: GameState): number | null {
  const upcoming = s.round + 1;
  return s.rules.revealRounds.find((r) => r >= upcoming) ?? null;
}

/** Runden, auf die „Falsche Zeugen" das nächste Auftauchen verschieben kann. */
export function zeugenTargets(s: GameState): number[] {
  const from = nextReveal(s);
  if (from === null) return [];
  return [-2, -1, 1, 2]
    .map((d) => from + d)
    .filter((r) => r >= s.round + 1 && r <= s.rules.maxRounds && !s.rules.revealRounds.includes(r));
}

/** Nachbarfelder, die die Einsatzleitung sperren darf. */
export function sperreTargets(s: GameState, map: GameMap): number[] {
  const p = s.players[s.turn];
  return [...new Set((map.adjacency[p.position] ?? []).map((c) => c.to))];
}

/** Fähigkeit des Spielers am Zug einsetzen. Wirft bei ungültigem Einsatz. */
export function applyAbility(s: GameState, map: GameMap, action: AbilityAction): GameState {
  if (!canUseAbility(s)) throw new Error('Die Fähigkeit ist gerade nicht verfügbar.');
  const kind = abilityOf(s, s.turn);
  if (kind !== action.kind) throw new Error('Diese Fähigkeit gehört jemand anderem.');

  const next = structuredClone(s);
  const a = next.abilities!;
  const who = next.players[next.turn];
  const note = (text: string, intel: boolean) =>
    // Der Schatten handelt vor seinem Zug – seine Meldung gehört zur kommenden Runde
    a.notes.push({ round: next.turn === 0 ? next.round + 1 : next.round, player: next.turn, ability: kind, text, intel });
  const schatten = next.players[0].position;

  switch (action.kind) {
    case 'sperre': {
      if (!sperreTargets(s, map).includes(action.node)) throw new Error('Nur ein Nachbarfeld kann gesperrt werden.');
      a.blocks.push({ node: action.node, until: next.round + 2 });
      note(`Straßensperre auf Feld ${action.node} – zwei Runden lang kommt der Schatten dort nicht durch.`, false);
      break;
    }
    case 'sprint':
      a.sprint = true;
      note(`${who.name} legt einen Sprint ein und zieht zweimal.`, false);
      break;
    case 'ortung':
      note(`Funkzentrale: Der Schatten hält sich ${districtOf(map, schatten)} auf.`, true);
      break;
    case 'witterung': {
      const near = hopsBetween(map, who.position, schatten) <= 2;
      note(
        near
          ? `Die Hunde schlagen an – der Schatten ist höchstens 2 Felder von ${who.name} entfernt!`
          : `Keine Witterung – der Schatten ist mehr als 2 Felder von ${who.name} entfernt.`,
        true,
      );
      break;
    }
    case 'kontrolle':
      a.control = true;
      note('Fahrkartenkontrolle: Das nächste Schattenticket wird überprüft.', false);
      break;
    case 'hafen':
      a.ferry = true;
      note(`Die Hafenpolizei stellt ${who.name} ein Boot bereit.`, false);
      break;
    case 'zeugen': {
      const from = nextReveal(s);
      if (from === null || !zeugenTargets(s).includes(action.to)) throw new Error('Auf diese Runde lässt sich das Auftauchen nicht verschieben.');
      next.rules.revealRounds = next.rules.revealRounds.map((r) => (r === from ? action.to : r)).sort((x, y) => x - y);
      note(`Falsche Zeugen! Das Auftauchen aus Runde ${from} wird auf Runde ${action.to} verlegt.`, false);
      break;
    }
  }
  a.used[next.turn] = true;
  return next;
}

/** Womit der Schatten zwischen zwei Feldern gefahren sein kann (für die Kontrolle). */
export function transportsBetween(map: GameMap, from: number, to: number): Transport[] {
  return [...new Set((map.adjacency[from] ?? []).filter((c) => c.to === to).map((c) => c.transport))];
}

export function controlText(round: number, transports: Transport[]): string {
  const names = transports.map((t) => TRANSPORT_NAME[t]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} oder ${names.at(-1)}` : names[0];
  return `Kontrolle in Runde ${round}: Das Schattenticket war ${list === 'Fähre' ? 'die Fähre' : `ein ${list}-Fahrschein`}.`;
}

/** Hat der Schritt von `prev` zu `next` etwas über den Schatten verraten? Dann kein Rückgängig darüber hinweg. */
export function revealedIntel(prev: GameState, next: GameState): boolean {
  const before = prev.abilities?.notes.length ?? 0;
  return (next.abilities?.notes.slice(before) ?? []).some((n) => n.intel);
}
