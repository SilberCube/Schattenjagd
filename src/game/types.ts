export type Transport = 'rad' | 'tram' | 'metro' | 'faehre';
/** Tickets, mit denen man ziehen kann. */
export type MoveTicket = 'rad' | 'tram' | 'metro' | 'schatten';
export type TicketType = MoveTicket | 'doppel';
export type Tickets = Record<TicketType, number>;

export interface MapNode {
  id: number;
  x: number;
  y: number;
}

export interface Edge {
  a: number;
  b: number;
  transport: Transport;
  /**
   * Felder, an denen die Linie zwischen a und b ohne Halt vorbeifährt (Tram fährt die
   * Straße entlang). Nur für die Darstellung – spielerisch zählt die direkte Verbindung.
   */
  via?: number[];
}

/** Eine Tram-/Metro-/Fährlinie (für Darstellung und Legende). */
export interface TransitLine {
  name: string;
  transport: Exclude<Transport, 'rad'>;
  /** Halte der Reihe nach. */
  stops: number[];
}

export interface Connection {
  to: number;
  transport: Transport;
}

export interface GameMap {
  name: string;
  width: number;
  height: number;
  nodes: MapNode[];
  edges: Edge[];
  adjacency: Record<number, Connection[]>;
  schattenStarts: number[];
  detectiveStarts: number[];
  /** Polyline des Flusses (nur Optik). */
  river: [number, number][];
  lines?: TransitLine[];
}

export type Role = 'schatten' | 'detektiv';

export interface Player {
  id: string;
  name: string;
  role: Role;
  /** Feld-ID. In der Detektiv-Sicht ist sie für den Schatten ggf. UNKNOWN. */
  position: number;
  tickets: Tickets;
}

export interface Rules {
  maxRounds: number;
  revealRounds: number[];
  detectiveTickets: Tickets;
  schattenTickets: Tickets;
  /** Verbrauchte Detektiv-Tickets gehen an den Schatten. */
  detectiveTicketsToSchatten: boolean;
}

export interface LogEntry {
  round: number;
  ticket: MoveTicket;
  position: number;
  revealed: boolean;
  partOfDouble: boolean;
}

/** Ein Zug irgendeines Spielers – für die Rekonstruktion des Tathergangs am Spielende. */
export interface TrailEntry {
  /** Index in players (0 = Schatten) */
  player: number;
  ticket: MoveTicket;
  to: number;
  /** Runde, in der der Zug stattfand */
  round: number;
}

export type GameStatus = 'running' | 'detectives_won' | 'schatten_won';

export interface GameState {
  rules: Rules;
  /** Anzahl bisheriger Schatten-Züge (= aktuelle Runde nach dem Schatten-Zug). */
  round: number;
  /** Index in players; 0 ist immer der Schatten. */
  turn: number;
  players: Player[];
  /** Startfeld des Schattens (geheim, für die Routen-Anzeige am Spielende). */
  schattenStart: number;
  log: LogEntry[];
  /** Startfelder aller Spieler (fehlt bei Spielständen von vor der Rekonstruktion). */
  starts?: number[];
  /** Alle Züge der Reihe nach (fehlt bei älteren Spielständen). */
  trail?: TrailEntry[];
  double: 'none' | 'first' | 'second';
  status: GameStatus;
  endReason: string | null;
  /** Zeitpunkt des Spielstarts in ms (fehlt bei älteren Spielständen) */
  startedAt?: number;
}

export interface Move {
  to: number;
  ticket: MoveTicket;
}
