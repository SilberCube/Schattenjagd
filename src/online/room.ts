/**
 * Spielraum für Online-/Hybrid-Spiele – reine Logik, läuft im Server (Cloudflare Durable Object)
 * und in den Tests. Ein Gerät wird über seine zufällige Kennung (token) erkannt und kann einen
 * oder mehrere Plätze belegen: im Hybrid-Modus belegt das Tablet alle Detektive, der Schatten
 * spielt am eigenen Handy.
 */
import {
  DETECTIVE_ABILITIES,
  MAX_DETECTIVES,
  MIN_DETECTIVES,
  applyAbility,
  applyMove,
  buildGameMap,
  createRng,
  shuffle,
  canDeclareDouble,
  createGame,
  declareDouble,
  detectiveView,
  revealedIntel,
} from '../game';
import type { DetectiveAbility, GameMap, GameState, MapData } from '../game';
import type { AbilitySettings, ClientMessage, RoomView } from './protocol';

export interface Room {
  code: string;
  createdAt: number;
  updatedAt: number;
  hostToken: string;
  mapName: string;
  map: MapData;
  detectiveCount: number;
  /** Namen je Platz (0 = Schatten). */
  names: string[];
  /** Belegung: Platz → Geräte-Kennung. */
  holders: Record<number, string>;
  phase: 'lobby' | 'game';
  game: GameState | null;
  /** Frühere Zustände für „Rückgängig" (nur wenige). */
  history: GameState[];
  /** Spezialfähigkeiten (fehlt bei älteren Räumen = aus) */
  abilities?: AbilitySettings;
}

const noAbilities = (): AbilitySettings => ({ on: false, random: true, roles: Array.from({ length: MAX_DETECTIVES + 1 }, () => null) });
const abilitiesOf = (r: Room) => r.abilities ?? noAbilities();

const MAX_HISTORY = 20;
const MAX_NAME = 16;

const defaultName = (seat: number) => (seat === 0 ? 'Schatten' : `Detektiv ${seat}`);
const cleanName = (name: unknown, seat: number) =>
  (typeof name === 'string' ? name : '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, MAX_NAME) || defaultName(seat);

export function createRoom(code: string, hostToken: string, mapName: string, map: MapData, now = Date.now()): Room {
  const detectiveCount = 3;
  return {
    code,
    createdAt: now,
    updatedAt: now,
    hostToken,
    mapName: mapName.slice(0, 40),
    map,
    detectiveCount,
    names: Array.from({ length: MAX_DETECTIVES + 1 }, (_, i) => defaultName(i)),
    holders: {},
    phase: 'lobby',
    game: null,
    history: [],
    abilities: noAbilities(),
  };
}

/** Spielkarte zum Raum (zwischengespeichert, da der Aufbau etwas kostet). */
const mapCache = new WeakMap<MapData, GameMap>();
export function roomMap(room: Room): GameMap {
  let m = mapCache.get(room.map);
  if (!m) {
    m = buildGameMap(room.map, room.mapName);
    mapCache.set(room.map, m);
  }
  return m;
}

const seatsOf = (room: Room, token: string) =>
  Object.entries(room.holders)
    .filter(([, t]) => t === token)
    .map(([s]) => Number(s));

/** Darf das Gerät den letzten Zug zurücknehmen? Nur den eigenen – und der Schatten nur innerhalb seines Doppelzugs. */
function undoAllowed(room: Room, token: string): boolean {
  const prev = room.history.at(-1);
  const game = room.game;
  if (!prev || !game || game.status !== 'running') return false;
  if (room.holders[prev.turn] !== token) return false;
  return prev.turn !== 0 || game.turn === 0;
}

export class RoomError extends Error {}

/**
 * Nachricht eines Geräts verarbeiten. Liefert den neuen Raum (oder denselben bei „nichts zu tun")
 * und wirft RoomError mit verständlicher Meldung, wenn die Aktion nicht erlaubt ist.
 */
export function handleMessage(room: Room, token: string, msg: ClientMessage, now = Date.now()): Room {
  const fail = (m: string): never => {
    throw new RoomError(m);
  };
  if (!msg || typeof msg !== 'object') fail('Unbekannte Nachricht.');
  const r: Room = structuredClone(room);
  r.updatedAt = now;
  const mine = seatsOf(r, token);
  const validSeat = (s: unknown): s is number =>
    Number.isInteger(s) && (s as number) >= 0 && (s as number) <= r.detectiveCount;
  const host = token === r.hostToken;

  switch (msg.t) {
    case 'claim': {
      if (!validSeat(msg.seat)) fail('Diesen Platz gibt es nicht.');
      if (r.holders[msg.seat] === token) return room;
      if (r.holders[msg.seat]) fail('Der Platz ist schon belegt.');
      if (msg.seat === 0 && mine.length) fail('Wer den Schatten spielt, braucht ein eigenes Gerät.');
      if (msg.seat !== 0 && mine.includes(0)) fail('Dieses Gerät spielt schon den Schatten.');
      r.holders[msg.seat] = token;
      if (msg.name !== undefined) r.names[msg.seat] = cleanName(msg.name, msg.seat);
      return r;
    }
    case 'release': {
      // Eigenen Platz freigeben – oder als Gastgeber den Platz eines Geräts, das verloren ging
      // (dann kann ihn ein anderes Gerät übernehmen, auch mitten im Spiel).
      if (!r.holders[msg.seat] || (r.holders[msg.seat] !== token && !host)) return room;
      delete r.holders[msg.seat];
      return r;
    }
    case 'rename': {
      if (!validSeat(msg.seat)) fail('Diesen Platz gibt es nicht.');
      if (r.holders[msg.seat] !== token && !host) fail('Nur der eigene Name kann geändert werden.');
      if (r.phase === 'game') fail('Namen kann man nur vor dem Spiel ändern.');
      r.names[msg.seat] = cleanName(msg.name, msg.seat);
      return r;
    }
    case 'count': {
      if (!host) fail('Nur wer den Raum eröffnet hat, kann die Spielerzahl ändern.');
      if (r.phase !== 'lobby') fail('Das Spiel läuft schon.');
      const n = msg.detectives;
      if (!Number.isInteger(n) || n < MIN_DETECTIVES || n > MAX_DETECTIVES) fail('Ungültige Anzahl.');
      r.detectiveCount = n;
      for (const s of Object.keys(r.holders).map(Number)) if (s > n) delete r.holders[s];
      // Rollen weggefallener Plätze vergessen – sonst gäbe es beim Wiederhinzufügen eine Fähigkeit doppelt
      if (r.abilities) r.abilities.roles = r.abilities.roles.map((x, i) => (i > n ? null : x));
      return r;
    }
    case 'abilities': {
      if (!host) fail('Nur wer den Raum eröffnet hat, kann die Fähigkeiten einstellen.');
      if (r.phase !== 'lobby') fail('Das Spiel läuft schon.');
      r.abilities = { ...abilitiesOf(r), on: !!msg.on, random: !!msg.random };
      return r;
    }
    case 'role': {
      if (r.phase !== 'lobby') fail('Das Spiel läuft schon.');
      if (!validSeat(msg.seat) || msg.seat === 0) fail('Diesen Platz gibt es nicht.');
      if (r.holders[msg.seat] !== token && !host) fail('Nur die eigene Rolle kann gewählt werden.');
      if (msg.role !== null && !DETECTIVE_ABILITIES.includes(msg.role)) fail('Diese Fähigkeit gibt es nicht.');
      const a = abilitiesOf(r);
      if (msg.role !== null && a.roles.some((x, i) => i !== msg.seat && i <= r.detectiveCount && x === msg.role)) {
        fail('Diese Fähigkeit hat schon jemand anderes.');
      }
      a.roles[msg.seat] = msg.role;
      r.abilities = a;
      return r;
    }
    case 'start': {
      if (!host) fail('Nur wer den Raum eröffnet hat, kann starten.');
      if (r.phase !== 'lobby') fail('Das Spiel läuft schon.');
      for (let s = 0; s <= r.detectiveCount; s++) if (!r.holders[s]) fail(`Platz „${r.names[s]}" ist noch frei.`);
      try {
        r.game = createGame(roomMap(r), {
          schattenName: r.names[0],
          detectiveNames: r.names.slice(1, r.detectiveCount + 1),
          seed: now,
          startedAt: now,
          abilities: startAbilities(r),
        });
      } catch (e) {
        // z. B. zu wenige Startfelder auf der Karte: verständliche Meldung statt „Interner Fehler"
        fail((e as Error).message);
      }
      r.history = [];
      r.phase = 'game';
      return r;
    }
    case 'move':
    case 'double':
    case 'ability': {
      const g = r.game;
      if (r.phase !== 'game' || !g) fail('Das Spiel hat noch nicht begonnen.');
      if (g!.status !== 'running') fail('Das Spiel ist vorbei.');
      if (r.holders[g!.turn] !== token) fail('Du bist nicht am Zug.');
      let next: GameState;
      try {
        if (msg.t === 'double') {
          if (!canDeclareDouble(g!)) fail('Doppelzug ist gerade nicht möglich.');
          next = declareDouble(g!);
        } else if (msg.t === 'ability') {
          if (!msg.action || typeof msg.action.kind !== 'string') fail('Ungültige Fähigkeit.');
          next = applyAbility(g!, roomMap(r), msg.action);
        } else {
          const m = msg.move;
          if (!m || !Number.isInteger(m.to) || typeof m.ticket !== 'string') fail('Ungültiger Zug.');
          next = applyMove(g!, roomMap(r), { to: m.to, ticket: m.ticket });
        }
      } catch (e) {
        if (e instanceof RoomError) throw e;
        throw new RoomError((e as Error).message);
      }
      // Hat der Schritt etwas über den Schatten verraten, gibt es kein Zurück mehr
      r.history = revealedIntel(g!, next!) ? [] : [...r.history, g!].slice(-MAX_HISTORY);
      r.game = next!;
      return r;
    }
    case 'undo': {
      if (!undoAllowed(r, token)) fail('Rückgängig ist gerade nicht möglich.');
      r.game = r.history.pop()!;
      return r;
    }
    case 'lobby': {
      // Nach Spielende zurück in den Warteraum (Revanche); Plätze bleiben belegt.
      if (!host) fail('Nur wer den Raum eröffnet hat, kann ein neues Spiel vorbereiten.');
      if (r.phase !== 'game' || r.game?.status === 'running') fail('Das Spiel läuft noch.');
      r.phase = 'lobby';
      r.game = null;
      r.history = [];
      return r;
    }
    default:
      fail('Unbekannte Nachricht.');
  }
  return r;
}

/** Fähigkeiten zum Spielstart: zufällig, oder gewählt (fehlende werden zufällig ergänzt). */
function startAbilities(r: Room): DetectiveAbility[] | 'random' | undefined {
  const a = abilitiesOf(r);
  if (!a.on) return undefined;
  if (a.random) return 'random';
  const chosen = a.roles.slice(1, r.detectiveCount + 1);
  const free = shuffle(createRng(r.updatedAt), DETECTIVE_ABILITIES.filter((x) => !chosen.includes(x)));
  return chosen.map((x) => x ?? free.pop()!);
}

/** Was ein Gerät vom Raum sehen darf. */
export function viewFor(room: Room, token: string, online: Set<string>): RoomView {
  const mine = seatsOf(room, token);
  let game = room.game;
  // Den echten Spielstand sieht nur das Schatten-Gerät – nach Spielende alle.
  if (game && game.status === 'running' && !mine.includes(0)) game = detectiveView(game);
  return {
    code: room.code,
    phase: room.phase,
    host: token === room.hostToken,
    mapName: room.mapName,
    detectiveCount: room.detectiveCount,
    seats: Array.from({ length: room.detectiveCount + 1 }, (_, i) => ({
      index: i,
      name: room.names[i],
      taken: !!room.holders[i],
      mine: room.holders[i] === token,
      online: !!room.holders[i] && online.has(room.holders[i]),
    })),
    game,
    canUndo: undoAllowed(room, token),
    abilities: abilitiesOf(room),
  };
}
