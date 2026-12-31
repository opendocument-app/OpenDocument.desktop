/*
  The overview: a drag moves a sheet. In a narrow window, as a wide one has tabs
  for the sheets.
*/
import { beforeEach, expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ viewport: { width: 600, height: 800 } });
const { pane, menu } = app;
const cards = () => pane('[data-viewer-overview-list] > li');
const names = () => cards().allTextContents();

beforeEach(async () => {
  await menu('edit-mode');
  await pane('[data-viewer-pen][aria-pressed=true]').waitFor();
  await pane('[data-viewer-overview-open]:visible').click();
  await cards().nth(1).waitFor();
}, 60_000);

/** Takes the first sheet under the second, and holds it there. */
async function dragDown() {
  const from = await cards().nth(0).boundingBox();
  const to = await cards().nth(1).boundingBox();
  const { mouse } = app.page;
  await mouse.move(from.x + 20, from.y + from.height / 2);
  await mouse.down();
  await mouse.move(to.x + 20, to.y + to.height - 3, { steps: 5 });
  await pane('[data-viewer-overview-list] > span').waitFor();
}

test('a drag moves a sheet', async () => {
  const [first, second] = await names();
  await dragDown();
  await app.page.mouse.up();
  await expect.poll(names).toEqual([second, first]);
  expect(await pane('[data-viewer-overview-list] > span').count()).toBe(0);
}, 60_000);

test('Escape lets go of it', async () => {
  const before = await names();
  await dragDown();
  await app.page.keyboard.press('Escape');
  await app.page.mouse.up();
  expect(await pane('[data-viewer-overview-list] > span').count()).toBe(0);
  expect(await names()).toEqual(before);
}, 60_000);
