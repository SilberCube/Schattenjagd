// Ende-zu-Ende-Test gegen den lokalen Cloudflare-Server. Vorher in einem zweiten Terminal: npm run server
// Aufruf: npm run test:server
import { it, expect } from 'vitest';
import { NEBELHAFEN_DATA, legalMoves, buildGameMap, UNKNOWN } from '../src/game';
const B = 'http://127.0.0.1:8787';
const T = 'tablet-token-00000001', P = 'phone-token-000000002';
function conn(code: string, token: string) {
  const ws = new WebSocket(`ws://127.0.0.1:8787/api/raum/${code}/ws?token=${token}`);
  const msgs: any[] = [];
  const waiters: ((m: any) => void)[] = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data as string); msgs.push(m); waiters.splice(0).forEach((w) => w(m)); };
  const open = new Promise((r) => (ws.onopen = r));
  const next = () => new Promise<any>((r) => waiters.push(r));
  return { ws, msgs, open, next, send: (m: any) => ws.send(JSON.stringify(m)), last: () => msgs.at(-1) };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
it('hybrid über den echten Server', async () => {
  const res = await fetch(B + '/api/raum', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: T, mapName: 'Nebelhafen', map: NEBELHAFEN_DATA }) });
  expect(res.status).toBe(201);
  const { code } = await res.json();
  const tab = conn(code, T); await tab.open; await sleep(200);
  expect(tab.msgs[0].t).toBe('welcome');
  const ph = conn(code, P); await ph.open; await sleep(200);
  tab.send({ t: 'count', detectives: 2 }); tab.send({ t: 'claim', seat: 1 }); tab.send({ t: 'claim', seat: 2 });
  ph.send({ t: 'claim', seat: 0, name: 'Max' }); await sleep(300);
  tab.send({ t: 'start' }); await sleep(300);
  const tv = tab.last().room, pv = ph.last().room;
  expect(tv.phase).toBe('game');
  expect(tv.game.players[0].position).toBe(UNKNOWN);
  expect(pv.game.players[0].position).not.toBe(UNKNOWN);
  expect(tv.seats[0]).toMatchObject({ name: 'Max', online: true, mine: false });
  const map = buildGameMap(NEBELHAFEN_DATA, 'x');
  ph.send({ t: 'move', move: legalMoves(pv.game, map)[0] }); await sleep(300);
  expect(tab.last().room.game.turn).toBe(1);
  // falscher Zug
  ph.send({ t: 'move', move: { to: 1, ticket: 'rad' } }); await sleep(200);
  expect(ph.last()).toMatchObject({ t: 'error', message: 'Du bist nicht am Zug.' });
  // Handy trennt und verbindet neu → bekommt Stand zurück
  ph.ws.close(); await sleep(300);
  expect(tab.last().room.seats[0].online).toBe(false);
  const ph2 = conn(code, P); await ph2.open; await sleep(300);
  expect(ph2.msgs[0].room.seats[0].mine).toBe(true);
  expect(ph2.msgs[0].room.game.round).toBe(1);
  const bad = new WebSocket('ws://127.0.0.1:8787/api/raum/ZZZZ/ws?token=' + T);
  const failed = await new Promise((r) => { bad.onerror = () => r(true); bad.onopen = () => r(false); });
  expect(failed).toBe(true);
  tab.ws.close(); ph2.ws.close();
}, 20000);
