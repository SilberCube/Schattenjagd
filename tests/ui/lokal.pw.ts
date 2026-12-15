/** Startseite → Rollenwahl → lokale Partie auf dem Stadtplan bis zur Zeitung → zurück zur Startseite. */
import { expect, test } from '@playwright/test';
import { endButton, playToEnd, watchErrors } from './partie';

test('lokale Partie von der Startseite bis zum Spielende', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');

  // Startseite
  await expect(page.getByRole('heading', { name: 'Schattenjagd' })).toBeVisible();
  await page.getByRole('button', { name: 'An einem Gerät' }).click();
  await page.getByRole('radio', { name: /Nebelhafen/ }).click();
  await page.getByRole('button', { name: 'Stadtplan', exact: true }).click();
  const lokal = page.locator('.mode-panel.lokal');
  await lokal.locator('label.field', { hasText: 'Schatten' }).locator('input').fill('Testschatten');
  await lokal.locator('.count-row').first().getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name Detektiv 1' }).fill('Anna');
  await page.getByRole('textbox', { name: 'Name Detektiv 2' }).fill('Ben');

  // Rollenwahl: „Wählen“ öffnet die Rollenseite, jeder Detektiv bekommt die erste freie Rolle
  await lokal.getByRole('button', { name: 'Wählen', exact: true }).click();
  const roles = page.locator('.roles-page:not(.hidden)');
  await expect(roles).toBeVisible();
  for (let i = 0; i < 2; i++) {
    const card = roles.locator('.role-card:not(.random):not(.chosen):not([disabled])').first();
    await card.click();
  }
  await expect(roles.locator('.roles-member .random')).toHaveCount(0);
  await roles.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.locator('.roles-page.hidden')).toHaveCount(1);
  const roleLines = lokal.locator('.det-role:not(.hidden)');
  await expect(roleLines).toHaveCount(2);
  await expect(roleLines.filter({ hasText: 'Rolle wird ausgelost' })).toHaveCount(0);

  // Partie
  await lokal.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(page.locator('svg[aria-label^="Stadtplan"]')).toBeVisible({ timeout: 30_000 });
  const moves = await playToEnd([page], 4170);
  console.log(`lokal: ${moves} Züge`);
  expect(moves).toBeGreaterThan(0); // Startfelder sind zufällig: ein früher Fang ist ein gültiges Ende

  // Spielende: Zeitung mit Ausgang, dann zurück zur Startseite
  await expect(page.locator('.overlay')).toContainText(/Schatten|Detektiv/);
  await expect(endButton(page)).toBeVisible();
  await page.getByRole('button', { name: 'Zur Startseite' }).click();
  await expect(page.locator('.mode-panel.lokal').getByRole('button', { name: 'Spiel starten' })).toBeVisible();

  expect(errors).toEqual([]);
});
