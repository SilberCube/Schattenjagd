/** Gemeinsame Helfer der Oberflächentests: Fehler sammeln und Züge auf dem Stadtplan (2D) spielen. */
import { expect, type Page } from '@playwright/test';

/** Sammelt Skriptfehler und Konsolenfehler der Seite; am Ende muss die Liste leer sein. */
export function watchErrors(page: Page, label = ''): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${label}pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Netzwerk-Rauschen (Favicon, abgebrochene Vorab-Ladevorgänge) ist kein Spielfehler
    if (/favicon|Failed to load resource/i.test(text)) return;
    errors.push(`${label}console: ${text}`);
  });
  return errors;
}

/** Kleiner fester Zufall: jede Partie gleich, Fehler lassen sich nachstellen. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Knopf in der Zeitung zum Spielende (die Seitenleiste hat denselben Knopf). */
export const endButton = (page: Page) => page.locator('.overlay').getByRole('button', { name: 'Tathergang ansehen' });

/**
 * Ein Schritt auf einer Seite: Umschläge öffnen/schließen (lokal) oder einen Zug machen –
 * Ziel-Feld antippen, erstes Ticket wählen. Gibt zurück, ob etwas passiert ist.
 */
export async function step(page: Page, random: () => number): Promise<'end' | 'moved' | 'overlay' | 'idle'> {
  if (await endButton(page).isVisible()) return 'end';
  const open = page.getByRole('button', { name: /Umschlag öffnen$/ });
  if (await open.isVisible()) {
    await open.click();
    return 'overlay';
  }
  const back = page.getByRole('button', { name: /^Weiter – / });
  if (await back.isVisible()) {
    await back.click();
    return 'overlay';
  }
  const targets = page.locator('g.node.target');
  const n = await targets.count();
  if (n === 0) return 'idle';
  // per Ereignis statt Mausklick: Figuren und Beschriftungen liegen teils über den Feldern
  await targets.nth(Math.floor(random() * n)).dispatchEvent('click');
  const ticket = page.locator('.ticket-btn').first();
  try {
    await ticket.waitFor({ state: 'visible', timeout: 3000 });
  } catch {
    return 'idle';
  }
  await ticket.click();
  return 'moved';
}

/** Spielt reihum auf allen Seiten, bis eine das Spielende (Zeitung) zeigt. Gibt die Zahl der Züge zurück. */
export async function playToEnd(pages: Page[], seed: number, maxSteps = 600): Promise<number> {
  const random = rng(seed);
  let moves = 0;
  let idle = 0;
  for (let i = 0; i < maxSteps; i++) {
    let any = false;
    for (const p of pages) {
      const r = await step(p, random);
      if (r === 'end') {
        // alle Geräte sehen die Zeitung
        for (const q of pages) await expect(endButton(q)).toBeVisible({ timeout: 20_000 });
        return moves;
      }
      if (r === 'moved') moves++;
      if (r !== 'idle') any = true;
    }
    idle = any ? 0 : idle + 1;
    if (idle > 100) throw new Error(`Spiel hängt nach ${moves} Zügen: niemand kann ziehen`);
    if (!any) await pages[0].waitForTimeout(150);
  }
  throw new Error(`Kein Spielende nach ${maxSteps} Schritten (${moves} Züge)`);
}
