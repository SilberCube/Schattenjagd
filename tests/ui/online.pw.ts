/**
 * Online-Raum gegen `wrangler dev`: zwei Geräte (getrennte Browser-Kontexte = eigene Gerätekennung).
 * Gastgeber eröffnet den Raum und spielt den Schatten, der Gast tritt per Code bei und übernimmt alle Detektive.
 */
import { expect, test, type Page } from '@playwright/test';
import { endButton, playToEnd, watchErrors } from './partie';

async function openOnline(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Schattenjagd' })).toBeVisible();
  await page.getByRole('button', { name: 'Online & Hybrid' }).click();
}

test('Online-Raum mit zwei Geräten bis zum Spielende', async ({ browser }) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  const hostErrors = watchErrors(host, 'Gastgeber ');
  const guestErrors = watchErrors(guest, 'Gast ');

  // Gastgeber eröffnet den Raum
  await openOnline(host);
  await host.locator('.mode-panel.online').getByRole('button', { name: 'Online-Spiel eröffnen' }).click();
  await expect(host.getByRole('heading', { name: 'Warteraum' })).toBeVisible({ timeout: 20_000 });
  const code = (await host.locator('.room-code').innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9]{4,8}$/);
  await host.getByRole('button', { name: 'Stadtplan', exact: true }).click();
  await host.locator('.count-row').first().getByRole('button', { name: '2', exact: true }).click();
  await host.getByRole('button', { name: 'Zufällig', exact: true }).click();
  await host.locator('ul.seats li.seat').first().getByRole('button', { name: 'Übernehmen' }).click();
  await expect(host.locator('ul.seats li.seat.mine')).toHaveCount(1);

  // Gast tritt mit dem Code bei und nimmt alle Detektive
  await openOnline(guest);
  await guest.getByRole('textbox', { name: 'Raum-Code' }).fill(code);
  await guest.getByRole('button', { name: 'Beitreten' }).click();
  await expect(guest.getByRole('heading', { name: 'Warteraum' })).toBeVisible({ timeout: 20_000 });
  await guest.getByRole('button', { name: 'Stadtplan', exact: true }).click();
  await guest.getByRole('button', { name: 'Alle freien Detektive auf dieses Gerät' }).click();
  await expect(guest.locator('ul.seats li.seat.mine')).toHaveCount(2);

  // Start (erst möglich, wenn alle Plätze belegt sind)
  const start = host.getByRole('button', { name: 'Spiel starten' });
  await expect(start).toBeEnabled();
  await start.click();
  for (const p of [host, guest]) await expect(p.locator('svg[aria-label^="Stadtplan"]')).toBeVisible({ timeout: 30_000 });

  const moves = await playToEnd([host, guest], 815);
  console.log(`online: ${moves} Züge`);
  expect(moves).toBeGreaterThan(0); // Startfelder sind zufällig: ein früher Fang ist ein gültiges Ende

  // Revanche bringt beide zurück in den Warteraum
  await host.locator('.overlay').getByRole('button', { name: 'Revanche' }).click();
  for (const p of [host, guest]) await expect(p.getByRole('heading', { name: 'Warteraum' })).toBeVisible({ timeout: 20_000 });

  expect([...hostErrors, ...guestErrors]).toEqual([]);
  await expect(endButton(host)).toHaveCount(0);
  await hostCtx.close();
  await guestCtx.close();
});
