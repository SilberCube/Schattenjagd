import { describe, expect, it } from 'vitest';
import { UNKNOWN, legalMoves } from '../game';
import { generateNebelhafen } from '../game/generator';
import type { ClientMessage } from './protocol';
import { RoomError, createRoom, handleMessage, roomMap, viewFor } from './room';
import type { Room } from './room';

const MAP = generateNebelhafen();
const HOST = 'host-token-0000000001';
const PHONE = 'phone-token-000000002';
const OTHER = 'other-token-000000003';

const send = (room: Room, token: string, ...msgs: ClientMessage[]) => msgs.reduce((r, m) => handleMessage(r, token, m), room);

/** Hybrid: Tablet (Gastgeber) spielt alle Detektive, Handy den Schatten. */
function hybridGame(): Room {
  let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
  r = send(r, HOST, { t: 'count', detectives: 2 }, { t: 'claim', seat: 1, name: 'Anna' }, { t: 'claim', seat: 2 });
  r = send(r, PHONE, { t: 'claim', seat: 0, name: 'Max' });
  return send(r, HOST, { t: 'start' });
}

describe('Spielraum', () => {
  it('Warteraum: Plätze belegen, Namen, starten', () => {
    const r = hybridGame();
    expect(r.phase).toBe('game');
    expect(r.game!.players.map((p) => p.name)).toEqual(['Max', 'Anna', 'Detektiv 2']);
  });

  it('nur der Gastgeber startet, und erst wenn alle Plätze belegt sind', () => {
    let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    r = send(r, HOST, { t: 'count', detectives: 1 }, { t: 'claim', seat: 1 });
    expect(() => send(r, HOST, { t: 'start' })).toThrow(/noch frei/);
    r = send(r, PHONE, { t: 'claim', seat: 0 });
    expect(() => send(r, PHONE, { t: 'start' })).toThrow(RoomError);
  });

  it('der Schatten braucht ein eigenes Gerät', () => {
    let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    r = send(r, HOST, { t: 'claim', seat: 1 });
    expect(() => send(r, HOST, { t: 'claim', seat: 0 })).toThrow(/eigenes Gerät/);
    r = send(r, PHONE, { t: 'claim', seat: 0 });
    expect(() => send(r, PHONE, { t: 'claim', seat: 2 })).toThrow(/Schatten/);
    expect(() => send(r, OTHER, { t: 'claim', seat: 1 })).toThrow(/belegt/);
  });

  it('Detektiv-Geräte sehen den Schatten nicht, das Schatten-Gerät schon', () => {
    const r = hybridGame();
    const online = new Set([HOST, PHONE]);
    const tablet = viewFor(r, HOST, online);
    const phone = viewFor(r, PHONE, online);
    expect(tablet.game!.players[0].position).toBe(UNKNOWN);
    expect(tablet.game!.schattenStart).toBe(UNKNOWN);
    expect(phone.game!.players[0].position).toBe(r.game!.players[0].position);
    expect(JSON.stringify(tablet)).not.toContain(`"schattenStart":${r.game!.schattenStart}`);
    expect(tablet.seats.filter((s) => s.mine).map((s) => s.index)).toEqual([1, 2]);
    expect(phone.seats[0]).toMatchObject({ mine: true, online: true, name: 'Max' });
  });

  it('nur wer am Zug ist, darf ziehen – und nur gültig', () => {
    let r = hybridGame();
    const move = legalMoves(r.game!, roomMap(r))[0];
    expect(() => send(r, HOST, { t: 'move', move })).toThrow(/nicht am Zug/);
    expect(() => send(r, PHONE, { t: 'move', move: { to: 99999, ticket: 'rad' } })).toThrow(/Ungültiger Zug/);
    r = send(r, PHONE, { t: 'move', move });
    expect(r.game!.turn).toBe(1);
    expect(r.game!.round).toBe(1);
  });

  it('Rückgängig: Detektiv den eigenen Zug, Schatten nicht nach Abgabe', () => {
    let r = hybridGame();
    r = send(r, PHONE, { t: 'move', move: legalMoves(r.game!, roomMap(r))[0] });
    expect(viewFor(r, PHONE, new Set()).canUndo).toBe(false);
    expect(() => send(r, PHONE, { t: 'undo' })).toThrow();
    const before = r.game!;
    r = send(r, HOST, { t: 'move', move: legalMoves(r.game!, roomMap(r))[0] });
    expect(viewFor(r, HOST, new Set()).canUndo).toBe(true);
    r = send(r, HOST, { t: 'undo' });
    expect(r.game).toEqual(before);
  });

  it('Gastgeber kann den Platz eines verlorenen Geräts freigeben', () => {
    let r = hybridGame();
    r = send(r, HOST, { t: 'release', seat: 0 });
    r = send(r, OTHER, { t: 'claim', seat: 0 });
    expect(viewFor(r, OTHER, new Set()).seats[0].mine).toBe(true);
    // Fremde dürfen das nicht
    expect(send(r, PHONE, { t: 'release', seat: 1 }).holders[1]).toBe(HOST);
  });

  it('weniger Detektive gibt überzählige Plätze frei', () => {
    let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    r = send(r, OTHER, { t: 'claim', seat: 3 });
    r = send(r, HOST, { t: 'count', detectives: 2 });
    expect(r.holders[3]).toBeUndefined();
  });
});

describe('Spielraum mit Spezialfähigkeiten', () => {
  function abilityGame(): Room {
    let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    r = send(r, HOST, { t: 'count', detectives: 2 }, { t: 'claim', seat: 1 }, { t: 'claim', seat: 2 });
    r = send(r, PHONE, { t: 'claim', seat: 0 });
    r = send(r, HOST, { t: 'abilities', on: true, random: false }, { t: 'role', seat: 1, role: 'ortung' });
    return r;
  }

  it('Rollen wählen: jede nur einmal, fehlende werden beim Start ergänzt', () => {
    let r = abilityGame();
    expect(() => send(r, HOST, { t: 'role', seat: 2, role: 'ortung' })).toThrow(/schon jemand/);
    expect(() => send(r, PHONE, { t: 'role', seat: 1, role: 'sprint' })).toThrow(/eigene Rolle/);
    expect(() => send(r, PHONE, { t: 'abilities', on: false, random: true })).toThrow(RoomError);
    r = send(r, HOST, { t: 'start' });
    const roles = r.game!.abilities!.roles;
    expect(roles[0]).toBe('zeugen');
    expect(roles[1]).toBe('ortung');
    expect(roles[2]).not.toBe('ortung');
  });

  it('nach einer Ortung gibt es kein Rückgängig', () => {
    let r = send(abilityGame(), HOST, { t: 'start' });
    const map = roomMap(r);
    r = send(r, PHONE, { t: 'move', move: legalMoves(r.game!, map)[0] });
    expect(r.game!.turn).toBe(1);
    r = send(r, HOST, { t: 'ability', action: { kind: 'ortung' } });
    expect(r.game!.abilities!.notes.at(-1)!.text).toMatch(/Funkzentrale/);
    expect(viewFor(r, HOST, new Set()).canUndo).toBe(false);
    expect(() => send(r, HOST, { t: 'ability', action: { kind: 'ortung' } })).toThrow();
    // Detektiv-Sicht verrät nur die Meldung, nicht das Feld
    expect(viewFor(r, HOST, new Set()).game!.players[0].position).toBe(UNKNOWN);
  });

  it('ältere Räume ohne Fähigkeiten-Einstellung starten ohne Fähigkeiten', () => {
    let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    delete r.abilities;
    r = send(r, HOST, { t: 'count', detectives: 1 }, { t: 'claim', seat: 1 });
    r = send(r, PHONE, { t: 'claim', seat: 0 });
    r = send(r, HOST, { t: 'start' });
    expect(r.game!.abilities).toBeUndefined();
  });
});

describe('Spielraum – Randfälle', () => {
  it('weniger und wieder mehr Detektive: keine Fähigkeit doppelt beim Start', () => {
    let r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    r = send(r, HOST, { t: 'abilities', on: true, random: false }, { t: 'count', detectives: 3 }, { t: 'role', seat: 3, role: 'sprint' });
    r = send(r, HOST, { t: 'count', detectives: 2 }, { t: 'role', seat: 2, role: 'sprint' }, { t: 'count', detectives: 3 });
    r = send(r, HOST, { t: 'claim', seat: 1 }, { t: 'claim', seat: 2 }, { t: 'claim', seat: 3 });
    r = send(r, PHONE, { t: 'claim', seat: 0 });
    r = send(r, HOST, { t: 'start' });
    const roles = r.game!.abilities!.roles.slice(1);
    expect(new Set(roles).size).toBe(3);
  });

  it('kaputte Nachrichten ergeben eine verständliche Meldung', () => {
    const r = createRoom('ABCD', HOST, 'Nebelhafen', MAP);
    expect(() => handleMessage(r, HOST, null as unknown as ClientMessage)).toThrow(RoomError);
    const named = handleMessage(r, HOST, { t: 'claim', seat: 1, name: 42 as unknown as string });
    expect(named.names[1]).toBe('Detektiv 1');
  });
});
