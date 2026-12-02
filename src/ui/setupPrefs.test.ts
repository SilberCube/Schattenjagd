import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFS, loadPrefs, rememberLineup, rotateRoles, savePrefs } from './setupPrefs';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

describe('Runde merken', () => {
  it('ohne Gespeichertes gilt die Vorgabe', () => {
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });

  it('liest die gespeicherte Runde wieder ein', () => {
    const p = { ...DEFAULT_PREFS, schattenName: 'Ben', names: ['Vincent', 'Mia', 'D3', 'D4', 'D5'], count: 2, abilityMode: 'wahl' as const, map: 'felsenburg' as const };
    savePrefs(p);
    expect(loadPrefs()).toEqual(p);
  });

  it('übersteht kaputte oder veraltete Daten', () => {
    localStorage.setItem('schattenjagd.runde', JSON.stringify({ names: [42, ''], count: 9, abilityMode: 'quatsch', roles: ['sprint', 'gibtsnicht'], map: 'atlantis' }));
    const p = loadPrefs();
    expect(p.names).toEqual(DEFAULT_PREFS.names);
    expect(p.count).toBe(5);
    expect(p.abilityMode).toBe('aus');
    expect(p.roles.slice(0, 2)).toEqual(['sprint', null]);
    expect(p.map).toBe('nebelhafen');
    localStorage.setItem('schattenjagd.runde', '{kaputt');
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });
});

describe('Revanche mit Rollentausch', () => {
  it('der erste Detektiv wird Schatten, der Schatten stellt sich hinten an', () => {
    expect(rotateRoles('Ben', ['Vincent', 'Mia'])).toEqual({ schattenName: 'Vincent', detectiveNames: ['Mia', 'Ben'] });
  });

  it('merkt sich die neue Aufstellung für die Startseite', () => {
    savePrefs({ ...DEFAULT_PREFS, names: ['Vincent', 'Mia', 'Alt3', 'Alt4', 'Alt5'], count: 2, abilityMode: 'zufall' });
    rememberLineup('Vincent', ['Mia', 'Ben']);
    const p = loadPrefs();
    expect(p.schattenName).toBe('Vincent');
    expect(p.names).toEqual(['Mia', 'Ben', 'Alt3', 'Alt4', 'Alt5']);
    expect(p.count).toBe(2);
    expect(p.abilityMode).toBe('zufall');
  });
});
