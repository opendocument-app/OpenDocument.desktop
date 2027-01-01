/*
  The page tells of outdated results for each sheet alone, and the note counts
  them all.
*/
import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ viewport: { width: 1200, height: 800 } });
const { pane, menu } = app;
const fake = (name) => app.page.evaluate((key) => window.fake[key], name);
const page = () => pane('iframe').contentFrame();
const tabs = () => pane('[data-viewer-sheet-list] > button');

/** The cell in the first column of the second row, of the sheet shown. */
const A2 = () => page().locator('.odr-sheet.odr-page-current tr').nth(2).locator('td').first();

async function type(text) {
  await A2().click();
  await app.page.keyboard.type(text);
  await app.page.keyboard.press('Enter');
}

async function turnTo(index) {
  await tabs().nth(index).click();
  await expect.poll(() => tabs().nth(index).getAttribute('aria-selected')).toBe('true');
}

const written = (count) => expect.poll(async () => (await fake('writes')).length, { timeout: 20_000 }).toBe(count);

/** The edit mode, which a new page after a save comes back to by itself. */
const inEditMode = () => pane('[data-viewer-pen][aria-pressed=true]').waitFor();

test('an edit counts the formulas on another sheet, and a save computes them', async () => {
  await menu('edit-mode');
  await inEditMode();
  const [first] = await tabs().allTextContents();
  await type('4321');
  await expect.poll(() => A2().textContent()).toContain('4321');
  await turnTo(1);
  await type(`=${first}!A2*10+7`);
  await menu('save');
  await written(1);
  await expect.poll(() => A2().textContent(), { timeout: 20_000 }).toContain('43217');
  await inEditMode();

  await turnTo(0);
  await type('5432');
  await expect.poll(() => A2().textContent()).toContain('5432');
  const note = pane('[data-viewer-stale]');
  await note.filter({ hasText: '1 formula cell shows' }).waitFor();

  // The sheet goes, and an undo brings it back with its outdated cell.
  await turnTo(1);
  await pane('[data-viewer-sheet-more]').click();
  await pane('[data-viewer-sheet-delete]').click();
  await expect.poll(() => tabs().count()).toBe(1);
  await note.waitFor({ state: 'hidden' });
  await pane('[data-viewer-undo]:visible').first().click();
  await expect.poll(() => tabs().count()).toBe(2);
  await note.waitFor();

  await menu('save');
  await written(2);
  await expect.poll(() => page().locator('.odr-sheet').nth(1).textContent(), { timeout: 20_000 }).toContain('54327');
  await note.waitFor({ state: 'hidden' });
}, 60_000);
