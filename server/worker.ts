/**
 * Schattenjagd-Server auf Cloudflare Workers.
 *
 * - Liefert die App selbst aus (Ordner dist/, siehe wrangler.jsonc → assets).
 * - POST /api/raum                → neuen Spielraum eröffnen, Antwort { code }
 * - GET  /api/raum/<CODE>         → gibt es den Raum? { exists }
 * - GET  /api/raum/<CODE>/ws      → WebSocket in den Raum; Gerätekennung als Unterprotokoll
 *                                   „kennung.<…>“ (ältere Apps: ?token=<Gerätekennung>)
 *
 * Grenzen (src/online/limits.ts): Räume je Adresse und Stunde, Verbindungen je Raum und Gerät,
 * Nachrichten je Verbindung.
 *
 * Jeder Raum ist ein Durable Object: genau eine Instanz weltweit hält den Spielstand,
 * prüft jeden Zug und schickt jedem Gerät nur seine Sicht. Mit der Hibernation-API
 * schläft der Raum zwischen den Zügen (kostet dann nichts) und wacht bei Nachrichten auf.
 */
import { DurableObject } from 'cloudflare:workers';
import { parseMapData } from '../src/game/mapData';
import { CODE_ALPHABET, CODE_LENGTH, isRoomCode, isToken } from '../src/online/protocol';
import type { ClientMessage, CreateRoomRequest, ServerMessage } from '../src/online/protocol';
import { RoomError, createRoom, handleMessage, viewFor } from '../src/online/room';
import type { Room } from '../src/online/room';
import { WS_PROTOCOL, admit, allowCreate, takeMessage, tokenFromProtocols } from '../src/online/limits';
import type { Bucket } from '../src/online/limits';

interface Env {
  ROOMS: DurableObjectNamespace<GameRoom>;
  LIMITS: DurableObjectNamespace<Limiter>;
  ASSETS: Fetcher;
  /** Erlaubte fremde Herkunft für die API (z. B. die GitHub-Pages-Adresse), kommagetrennt. */
  ALLOWED_ORIGINS?: string;
}

/** Räume verfallen nach so langer Ruhe. */
const ROOM_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_BODY = 1_000_000;

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, GET', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
}

const json = (data: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/** Gerätekennung einer WebSocket-Anfrage: aus dem Unterprotokoll, sonst (ältere Apps) aus der Adresse. */
function requestToken(req: Request): { token: string; viaProtocol: boolean } {
  const fromHeader = tokenFromProtocols(req.headers.get('Sec-WebSocket-Protocol'));
  if (fromHeader) return { token: fromHeader, viaProtocol: true };
  return { token: new URL(req.url).searchParams.get('token') ?? '', viaProtocol: false };
}

/** Was jede Verbindung über das Schlafen hinweg behält. */
interface SocketInfo {
  opened: number;
  bucket?: Bucket;
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const headers = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    if (url.pathname === '/api/raum' && req.method === 'POST') {
      const len = Number(req.headers.get('Content-Length') ?? 0);
      if (len > MAX_BODY) return json({ error: 'Karte zu groß.' }, 413, headers);
      const ip = req.headers.get('CF-Connecting-IP') ?? 'unbekannt';
      if (!(await env.LIMITS.get(env.LIMITS.idFromName(ip)).allowCreate()))
        return json({ error: 'Zu viele neue Räume – bitte später nochmal versuchen.' }, 429, headers);
      let body: CreateRoomRequest;
      try {
        const text = await req.text();
        if (text.length > MAX_BODY) return json({ error: 'Karte zu groß.' }, 413, headers);
        body = JSON.parse(text) as CreateRoomRequest;
        if (!isToken(body.token)) throw new Error('Ungültige Gerätekennung.');
        body.map = parseMapData(body.map);
        if (typeof body.mapName !== 'string') throw new Error('Kartenname fehlt.');
      } catch (e) {
        return json({ error: (e as Error).message }, 400, headers);
      }
      // Freien Code suchen (bei Kollision neu würfeln)
      for (let i = 0; i < 8; i++) {
        const code = randomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        if (await stub.init(code, body.token, body.mapName, body.map)) return json({ code }, 201, headers);
      }
      return json({ error: 'Kein freier Raum-Code gefunden, bitte nochmal versuchen.' }, 503, headers);
    }

    const info = url.pathname.match(/^\/api\/raum\/([A-Z0-9]+)$/);
    if (info && req.method === 'GET') {
      if (!isRoomCode(info[1])) return json({ exists: false }, 200, headers);
      const exists = await env.ROOMS.get(env.ROOMS.idFromName(info[1])).exists();
      return json({ exists }, 200, headers);
    }

    const ws = url.pathname.match(/^\/api\/raum\/([A-Z0-9]+)\/ws$/);
    if (ws && req.method === 'GET') {
      const code = ws[1];
      const { token } = requestToken(req);
      if (!isRoomCode(code) || !isToken(token)) return json({ error: 'Ungültiger Raum-Code.' }, 400, headers);
      if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'WebSocket erwartet.' }, 426, headers);
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
    }

    return json({ error: 'Nicht gefunden.' }, 404, headers);
  },
} satisfies ExportedHandler<Env>;

export class GameRoom extends DurableObject<Env> {
  private room: Room | null | undefined;

  private async load(): Promise<Room | null> {
    if (this.room === undefined) this.room = (await this.ctx.storage.get<Room>('room')) ?? null;
    return this.room;
  }

  private async save(room: Room): Promise<void> {
    this.room = room;
    await this.ctx.storage.put('room', room);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  /** Raum anlegen; false, wenn es den Code schon gibt. */
  async init(code: string, token: string, mapName: string, map: Room['map']): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(createRoom(code, token, mapName, map));
    return true;
  }

  async exists(): Promise<boolean> {
    return (await this.load()) !== null;
  }

  /** Verfallener Raum: alles löschen. */
  async alarm(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'Raum abgelaufen');
    await this.ctx.storage.deleteAll();
    this.room = null;
  }

  async fetch(req: Request): Promise<Response> {
    const room = await this.load();
    if (!room) return new Response(JSON.stringify({ error: 'Diesen Raum gibt es nicht (mehr).' }), { status: 404 });
    const { token, viaProtocol } = requestToken(req);
    // Raum voll? Eigene ältere Verbindungen (hängend nach Funkloch) machen Platz.
    const sockets = this.ctx.getWebSockets().sort((a, b) => this.info(a).opened - this.info(b).opened);
    const { accept, close } = admit(sockets.map((w) => this.ctx.getTags(w)[0] ?? ''), token);
    if (!accept) return new Response(JSON.stringify({ error: 'Der Raum ist voll.' }), { status: 503 });
    for (const i of close) {
      try {
        sockets[i].close(1000, 'Neue Verbindung dieses Geräts');
      } catch {
        // schon zu
      }
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // Kennung als Tag: so wissen wir nach dem Aufwachen, welches Gerät welche Verbindung ist.
    this.ctx.acceptWebSocket(server, [token]);
    server.serializeAttachment({ opened: Date.now() } satisfies SocketInfo);
    this.send(server, { t: 'welcome', map: room.map, mapName: room.mapName, room: viewFor(room, token, this.online()) });
    this.broadcast(room);
    return new Response(null, { status: 101, webSocket: client, headers: viaProtocol ? { 'Sec-WebSocket-Protocol': WS_PROTOCOL } : {} });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const room = await this.load();
    const token = this.ctx.getTags(ws)[0];
    if (!room || !token) return ws.close(1011, 'Raum nicht gefunden');
    if (typeof data !== 'string' || data.length > 10_000) return this.send(ws, { t: 'error', message: 'Nachricht zu groß.' });
    const info = this.info(ws);
    const rate = takeMessage(info.bucket, Date.now());
    ws.serializeAttachment({ ...info, bucket: rate.bucket } satisfies SocketInfo);
    if (!rate.ok) return this.send(ws, { t: 'error', message: 'Zu viele Nachrichten – bitte kurz warten.' });
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data) as ClientMessage;
    } catch {
      return this.send(ws, { t: 'error', message: 'Unlesbare Nachricht.' });
    }
    try {
      const next = handleMessage(room, token, msg);
      if (next === room) return;
      await this.save(next);
      this.broadcast(next);
    } catch (e) {
      this.send(ws, { t: 'error', message: e instanceof RoomError ? e.message : 'Interner Fehler.' });
      if (!(e instanceof RoomError)) console.error(e);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    ws.close();
    const room = await this.load();
    if (room) this.broadcast(room, ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private info(ws: WebSocket): SocketInfo {
    const a = ws.deserializeAttachment() as SocketInfo | null;
    return a && typeof a.opened === 'number' ? a : { opened: 0 };
  }

  private online(except?: WebSocket): Set<string> {
    return new Set(this.ctx.getWebSockets().filter((w) => w !== except).flatMap((w) => this.ctx.getTags(w)));
  }

  private broadcast(room: Room, except?: WebSocket): void {
    const online = this.online(except);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const token = this.ctx.getTags(ws)[0];
      this.send(ws, { t: 'room', room: viewFor(room, token, online) });
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Verbindung schon zu
    }
  }
}

/**
 * Zähler für neue Räume je Adresse (eine Instanz je IP). Nur im Speicher: schläft die Instanz ein,
 * beginnt die Zählung neu – das reicht gegen Massenanlage und kostet keinen Speicherplatz.
 */
export class Limiter extends DurableObject<Env> {
  private times: number[] = [];

  async allowCreate(): Promise<boolean> {
    const r = allowCreate(this.times, Date.now());
    this.times = r.times;
    return r.ok;
  }
}
