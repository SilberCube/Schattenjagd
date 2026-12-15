/**
 * Verbindung der App zum Spielraum-Server: Raum eröffnen, beitreten, Nachrichten.
 * Verbindet sich nach Abbrüchen (Handy im Standby, Funkloch) selbst wieder.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildGameMap } from '../game';
import type { GameMap, MapData } from '../game';
import { isRoomCode } from './protocol';
import { WS_PROTOCOL, tokenProtocol } from './limits';
import type { ClientMessage, CreateRoomRequest, RoomView, ServerMessage } from './protocol';

const TOKEN_KEY = 'schattenjagd.geraet';
const ROOM_KEY = 'schattenjagd.onlineRaum';

/** Adresse des Servers: fest eingebaut (VITE_SERVER_URL) oder dieselbe Adresse wie die App. */
const CONFIGURED = (import.meta.env.VITE_SERVER_URL as string | undefined)?.replace(/\/$/, '') ?? '';
export const SERVER_BASE = CONFIGURED || location.origin;
/** Auf GitHub Pages gibt es keinen Server – dort nur, wenn eine Server-Adresse eingebaut ist. */
export const ONLINE_AVAILABLE = CONFIGURED !== '' || !location.hostname.endsWith('github.io');

/** Zufällige, dauerhafte Kennung dieses Geräts (darüber erkennt der Server „seine" Plätze wieder). */
export function deviceToken(): string {
  try {
    const t = localStorage.getItem(TOKEN_KEY);
    if (t && /^[A-Za-z0-9-]{16,64}$/.test(t)) return t;
  } catch {
    // weiter unten neu erzeugen
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const t = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  try {
    localStorage.setItem(TOKEN_KEY, t);
  } catch {
    // ohne Speicher gilt die Kennung nur bis zum Neuladen
  }
  return t;
}

/** Zuletzt besuchter Raum (für „Online-Spiel fortsetzen"). */
export function lastRoom(): string | null {
  try {
    const c = localStorage.getItem(ROOM_KEY);
    return c && isRoomCode(c) ? c : null;
  } catch {
    return null;
  }
}
export function rememberRoom(code: string | null): void {
  try {
    if (code) localStorage.setItem(ROOM_KEY, code);
    else localStorage.removeItem(ROOM_KEY);
  } catch {
    // egal
  }
}

/** Link zum Beitreten (für QR-Code und Teilen). */
export function joinLink(code: string): string {
  const u = new URL(location.href);
  u.search = `?raum=${code}`;
  u.hash = '';
  return u.toString();
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(SERVER_BASE + path, init);
  } catch {
    throw new Error('Server nicht erreichbar – Internetverbindung prüfen.');
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Serverfehler ${res.status}`);
  return body;
}

export async function createRoom(map: MapData, mapName: string): Promise<string> {
  const req: CreateRoomRequest = { token: deviceToken(), map, mapName };
  const { code } = await api<{ code: string }>('/api/raum', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  return code;
}

export async function roomExists(code: string): Promise<boolean> {
  if (!isRoomCode(code)) return false;
  return (await api<{ exists: boolean }>(`/api/raum/${code}`)).exists;
}

export type ConnectionStatus = 'verbinde' | 'verbunden' | 'getrennt' | 'unbekannt';

export interface RoomConnection {
  status: ConnectionStatus;
  room: RoomView | null;
  map: GameMap | null;
  /** Letzte Fehlermeldung des Servers (verschwindet nach einigen Sekunden). */
  error: string | null;
  send: (msg: ClientMessage) => void;
  /** Getrennt: Zeitpunkt (ms) des nächsten Verbindungsversuchs, sonst null. */
  retryAt: number | null;
  /** Kurz nach dem Wiederverbinden true (für die Meldung „Wieder verbunden“). */
  reconnected: boolean;
  /** Nicht warten, sondern sofort neu verbinden. */
  reconnect: () => void;
}

/** Hält die WebSocket-Verbindung zu einem Raum offen. */
export function useRoom(code: string): RoomConnection {
  const [status, setStatus] = useState<ConnectionStatus>('verbinde');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [mapData, setMapData] = useState<{ data: MapData; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [reconnected, setReconnected] = useState(false);
  const retryNow = useRef<() => void>(() => {});

  useEffect(() => {
    let alive = true;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Gab es in diesem Raum schon einmal eine Verbindung? Dann ist ein neues onopen ein Wiederverbinden. */
    let everOpened = false;
    const token = deviceToken();

    const connect = () => {
      if (!alive) return;
      setRetryAt(null);
      setStatus((s) => (s === 'verbunden' ? 'getrennt' : s));
      // Kennung als Unterprotokoll statt in der Adresse (Adressen landen in Protokollen und Verläufen)
      const ws = new WebSocket(`${SERVER_BASE.replace(/^http/, 'ws')}/api/raum/${code}/ws`, [WS_PROTOCOL, tokenProtocol(token)]);
      wsRef.current = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        retry = 0;
        setStatus('verbunden');
        if (everOpened) setReconnected(true);
        everOpened = true;
      };
      ws.onmessage = (e) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(e.data as string) as ServerMessage;
        } catch {
          return;
        }
        if (msg.t === 'welcome') {
          setMapData({ data: msg.map, name: msg.mapName });
          setRoom(msg.room);
        } else if (msg.t === 'room') setRoom(msg.room);
        else if (msg.t === 'error') setError(msg.message);
      };
      ws.onclose = async () => {
        if (!alive) return;
        setStatus('getrennt');
        // Gibt es den Raum überhaupt (noch)? Sonst nicht endlos versuchen.
        if (!opened) {
          try {
            if (!(await roomExists(code))) {
              if (alive) setStatus('unbekannt');
              return;
            }
          } catch {
            // Server nicht erreichbar – später nochmal
          }
          // Während des Nachfragens schon neu verbunden (App wieder im Vordergrund)? Dann keine zweite Verbindung.
          if (!alive || wsRef.current !== ws) return;
        }
        retry++;
        const delay = Math.min(1000 * 2 ** Math.min(retry, 4), 15000);
        setRetryAt(Date.now() + delay);
        timer = setTimeout(connect, delay);
      };
    };
    connect();

    // Wieder da (Bildschirm an, App im Vordergrund) → sofort neu verbinden statt zu warten
    const wake = () => {
      if (document.visibilityState === 'visible' && wsRef.current?.readyState === WebSocket.CLOSED) {
        clearTimeout(timer);
        connect();
      }
    };
    retryNow.current = () => {
      if (wsRef.current?.readyState === WebSocket.CLOSED) {
        clearTimeout(timer);
        connect();
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      wsRef.current?.close();
    };
  }, [code]);

  useEffect(() => {
    if (!reconnected) return;
    const t = setTimeout(() => setReconnected(false), 2500);
    return () => clearTimeout(t);
  }, [reconnected]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    else setError('Keine Verbindung – Nachricht nicht gesendet.');
  }, []);

  const map = useMemo(() => (mapData ? buildGameMap(mapData.data, mapData.name) : null), [mapData]);
  const reconnect = useCallback(() => retryNow.current(), []);
  return { status, room, map, error, send, retryAt, reconnected, reconnect };
}

const ACTIVE_KEY = 'schattenjagd.onlineAktiv';
/** Raum, in dem dieses Gerät gerade ist – nach Neuladen/App-Neustart direkt dorthin zurück. */
export function activeRoom(): string | null {
  try {
    const c = localStorage.getItem(ACTIVE_KEY);
    return c && isRoomCode(c) ? c : null;
  } catch {
    return null;
  }
}
export function setActiveRoom(code: string | null): void {
  try {
    if (code) localStorage.setItem(ACTIVE_KEY, code);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // egal
  }
}
