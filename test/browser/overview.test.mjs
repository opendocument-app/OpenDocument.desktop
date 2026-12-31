/*
  The overview: a drag moves a sheet, one at a time. In a narrow window, as a wide one has tabs
  for the sheets.
*/
import { beforeEach, expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ viewport: { width: 600, height: 800 }, hasTouch: true });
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

test('two fingers drag one sheet', async () => {
  const touch = await app.page.context().newCDPSession(app.page);
  const fingers = [];
  for (const id of [0, 1]) {
    const { x, y, height } = await cards().nth(id).boundingBox();
    fingers.push({ id, x: x + 20, y: y + height / 2 });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers });
  }
  const lines = pane('[data-viewer-overview-list] > span');
  await lines.first().waitFor();
  // Longer than the press that picks one up.
  await app.page.waitForTimeout(600);
  expect(await lines.count()).toBe(1);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => lines.count()).toBe(0);
}, 60_000);
