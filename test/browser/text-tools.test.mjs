/*
  The tools of a text that the page and the window share: each is a call to the
  page, and what it tells back shows in the strip.
*/
import { beforeEach, expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ file: 'sample.odt', viewport: { width: 1400, height: 900 } });
const { pane, menu } = app;
const page = () => pane('iframe').contentFrame();
const fake = (name) => app.page.evaluate((key) => window.fake[key], name);
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

beforeEach(async () => {
  await menu('edit-mode');
  await pane('[data-viewer-pen][aria-pressed=true]').waitFor();
}, 60_000);

const intoText = () => page().locator('x-s').first().click();

test('a table comes in, and its rows are changed where the caret is', async () => {
  const structure = pane('[data-viewer-structure]');
  const before = await page().locator('tr').count();
  await intoText();
  expect(await structure.isVisible()).toBe(false);
  await pane('[data-viewer-insert=table]').click();
  await expect.poll(() => page().locator('tr').count()).toBe(before + 3);
  await structure.waitFor();
  await pane('[data-viewer-structure-call=insertRows][data-viewer-structure-where=below]').click();
  await expect.poll(() => page().locator('tr').count()).toBe(before + 4);
  await pane('[data-viewer-structure-call=deleteColumns]').click();
  await pane('[data-viewer-structure-call=removeTable]').click();
  await expect.poll(() => page().locator('tr').count()).toBe(before);
}, 60_000);

test('an insert asks for a caret first', async () => {
  await pane('[data-viewer-insert=table]').click();
  await pane('[data-viewer-alert]').filter({ hasText: 'Put the cursor' }).waitFor();
}, 60_000);

test('a picture goes in at the caret', async () => {
  const before = await page().locator('img').count();
  await intoText();
  const picture = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') };
  await pane('[data-viewer-image]').setInputFiles(picture);
  await expect.poll(() => page().locator('img').count()).toBe(before + 1);
}, 60_000);

test('the pen shows as armed, and goes down with the edit mode', async () => {
  const pen = pane('[data-viewer-draw=pen]');
  await pen.click();
  await expect.poll(() => pen.getAttribute('aria-pressed')).toBe('true');
  await pen.click();
  await expect.poll(() => pen.getAttribute('aria-pressed')).toBe('false');
  await pen.click();
  await expect.poll(() => pen.getAttribute('aria-pressed')).toBe('true');
  await menu('edit-mode');
  await expect.poll(() => pen.getAttribute('aria-pressed')).toBe('false');
}, 60_000);

test('a print has what is typed, and the page goes on', async () => {
  await intoText();
  await app.page.keyboard.type('Zebra ');
  await menu('print');
  await expect.poll(async () => (await fake('prints')).length, { timeout: 20_000 }).toBe(1);
  const [html] = await fake('prints');
  expect(html).toContain('Zebra');
  expect(html).not.toContain('<script');

  // The engine renders for the window again, and takes its edits.
  await app.page.keyboard.type('Giraffe ');
  await menu('save');
  await expect.poll(async () => (await fake('writes')).length, { timeout: 20_000 }).toBe(1);
  await menu('print');
  await expect.poll(async () => (await fake('prints')).length, { timeout: 20_000 }).toBe(2);
  expect((await fake('prints'))[1]).toContain('Giraffe');
}, 60_000);

test('a link opens outside, in the edit mode only with Ctrl', async () => {
  await page().locator('body').evaluate((body) => {
    const link = Object.assign(document.createElement('a'), { href: 'https://example.org/', id: 'out', textContent: 'out' });
    body.prepend(link);
  });
  await page().locator('#out').click();
  await menu('edit-mode');
  await pane('[data-viewer-pen][aria-pressed=false]').waitFor();
  expect(await fake('links')).toEqual([]);
  await page().locator('#out').click();
  await expect.poll(() => fake('links')).toEqual(['https://example.org/']);
}, 60_000);
