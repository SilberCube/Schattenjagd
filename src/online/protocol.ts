/**
 * Nachrichten zwischen Gerät und Spielraum-Server (WebSocket, JSON).
 * Der Server kennt den vollständigen Spielstand; jedes Gerät bekommt nur die Sicht,
 * die ihm zusteht (der Schatten-Standort bleibt beim Schatten-Gerät).
 */
import type { AbilityAction, DetectiveAbility, GameState, MapData, Move } from '../game';

/** Spezialfähigkeiten im Warteraum: an/aus, zufällig verteilen oder selbst wählen. */
export interface AbilitySettings {
  on: boolean;
  random: boolean;
  /** Gewählte Fähigkeit je Platz (Index 0 = Schatten, ungenutzt) */
  roles: (DetectiveAbility | null)[];
}

/** Platz am Tisch: 0 = Schatten, 1… = Detektive. */
export interface SeatView {
  index: number;
  name: string;
  /** Ist der Platz von einem Gerät belegt? */
  taken: boolean;
  /** Von diesem Gerät belegt? */
  mine: boolean;
  /** Ist das Gerät, das den Platz belegt, gerade verbunden? */
  online: boolean;
}

export interface RoomView {
  code: string;
  phase: 'lobby' | 'game';
  /** Dieses Gerät hat den Raum eröffnet (darf Spieleranzahl ändern und starten). */
  host: boolean;
  mapName: string;
  detectiveCount: number;
  seats: SeatView[];
  /** Sicht auf das Spiel (gefiltert), nur in der Phase „game". */
  game: GameState | null;
  /** Darf dieses Gerät den letzten Zug zurücknehmen? */
  canUndo: boolean;
  abilities: AbilitySettings;
}

export type ClientMessage =
  | { t: 'claim'; seat: number; name?: string }
  | { t: 'release'; seat: number }
  | { t: 'rename'; seat: number; name: string }
  | { t: 'count'; detectives: number }
  | { t: 'start' }
  | { t: 'move'; move: Move }
  | { t: 'double' }
  | { t: 'abilities'; on: boolean; random: boolean }
  | { t: 'role'; seat: number; role: DetectiveAbility | null }
  | { t: 'ability'; action: AbilityAction }
  | { t: 'undo' }
  | { t: 'lobby' };

export type ServerMessage =
  /** Beim Verbinden: Karte (einmalig, groß) und Raumzustand. */
  | { t: 'welcome'; map: MapData; mapName: string; room: RoomView }
  | { t: 'room'; room: RoomView }
  | { t: 'error'; message: string };

/** Anfrage zum Eröffnen eines Raums. */
export interface CreateRoomRequest {
  token: string;
  mapName: string;
  map: MapData;
}

/** Raum-Codes: ohne leicht verwechselbare Zeichen (0/O, 1/I/L). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;
export const isRoomCode = (s: string) => new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(s);
/** Geräte-Kennung: zufällig, im Gerät gespeichert. */
export const isToken = (s: string) => /^[A-Za-z0-9-]{16,64}$/.test(s);
