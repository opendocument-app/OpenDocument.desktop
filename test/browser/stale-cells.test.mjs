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

async function typeAt(x, y, text) {
  await pane('iframe').click({ position: { x, y } });
  await app.page.keyboard.type(text);
  await app.page.keyboard.press('Enter');
}

/** The edit mode, which a new page after a save comes back to by itself. */
const inEditMode = () => pane('[data-viewer-pen][aria-pressed=true]').waitFor();

test('an edit counts the formulas on another sheet, and a save computes them', async () => {
  await menu('edit-mode');
  await inEditMode();
  const [first] = await tabs().allTextContents();
  await typeAt(110, 70, '5');
  const name = await page().locator('.odr-sheet.odr-page-current').evaluate((table) => {
    const rows = [...table.querySelectorAll('tr')].filter((row) => row.querySelector('td'));
    const row = rows.findIndex((r) => [...r.querySelectorAll('td')].some((td) => td.textContent.trim() === '5'));
    const column = [...rows[row].querySelectorAll('td')].findIndex((td) => td.textContent.trim() === '5');
    return String.fromCharCode(65 + column) + (row + 1);
  });
  await tabs().nth(1).click();
  await typeAt(110, 70, `=${first}!${name}*1000+7`);
  await menu('save');
  await expect.poll(async () => (await fake('writes')).length, { timeout: 20_000 }).toBe(1);
  await page().getByText('5007', { exact: true }).waitFor();
  await inEditMode();

  await tabs().nth(0).click();
  await typeAt(110, 70, '6');
  const note = pane('[data-viewer-stale]');
  await note.filter({ hasText: '1 formula cell shows' }).waitFor();
  await menu('save');
  await expect.poll(async () => (await fake('writes')).length, { timeout: 20_000 }).toBe(2);
  await note.waitFor({ state: 'hidden' });
  // The new page is there, before it turns.
  const result = page().getByText('6007', { exact: true });
  await result.waitFor({ state: 'attached' });
  await inEditMode();
  await tabs().nth(1).click();
  await result.waitFor();
}, 60_000);
