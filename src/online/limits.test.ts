import { describe, expect, it } from 'vitest';
import {
  MAX_SOCKETS_PER_ROOM,
  MAX_SOCKETS_PER_TOKEN,
  MSG_BURST,
  ROOMS_PER_HOUR,
  WS_PROTOCOL,
  admit,
  allowCreate,
  takeMessage,
  tokenFromProtocols,
  tokenProtocol,
} from './limits';

const TOKEN = 'abcdef0123456789abcd';

describe('Nachrichtenbremse', () => {
  it('lässt einen Schwall durch, bremst dann und füllt mit der Zeit nach', () => {
    let b = takeMessage(null, 0).bucket;
    for (let i = 1; i < MSG_BURST; i++) {
      const r = takeMessage(b, 0);
      expect(r.ok).toBe(true);
      b = r.bucket;
    }
    expect(takeMessage(b, 0).ok).toBe(false);
    expect(takeMessage(b, 1000).ok).toBe(true);
  });

  it('übersteht kaputte gespeicherte Werte', () => {
    expect(takeMessage({ tokens: NaN, last: 0 }, 5).ok).toBe(true);
  });
});

describe('Verbindungen', () => {
  it('schließt die ältesten Verbindungen desselben Geräts', () => {
    const sockets = Array.from({ length: MAX_SOCKETS_PER_TOKEN }, () => TOKEN);
    const r = admit(['x', ...sockets], TOKEN);
    expect(r.accept).toBe(true);
    expect(r.close).toEqual([1]);
  });

  it('lehnt ab, wenn der Raum voll ist', () => {
    const full = Array.from({ length: MAX_SOCKETS_PER_ROOM }, (_, i) => `t${i}`);
    expect(admit(full, TOKEN).accept).toBe(false);
    // eigene alte Verbindung zählt nicht, sie wird ersetzt
    expect(admit([...full.slice(1), TOKEN], TOKEN).accept).toBe(true);
  });
});

describe('Raumeröffnung', () => {
  it('erlaubt nur eine gewisse Zahl je Stunde', () => {
    let times: number[] = [];
    for (let i = 0; i < ROOMS_PER_HOUR; i++) {
      const r = allowCreate(times, i);
      expect(r.ok).toBe(true);
      times = r.times;
    }
    expect(allowCreate(times, 100).ok).toBe(false);
    expect(allowCreate(times, 60 * 60 * 1000 + 50).ok).toBe(true);
  });
});

describe('Kennung im Unterprotokoll', () => {
  it('liest die Kennung aus dem Kopf, nicht aus Fremdem', () => {
    expect(tokenFromProtocols(`${WS_PROTOCOL}, ${tokenProtocol(TOKEN)}`)).toBe(TOKEN);
    expect(tokenFromProtocols(`${WS_PROTOCOL}, kennung.zu-kurz`)).toBeNull();
    expect(tokenFromProtocols(null)).toBeNull();
  });
});
