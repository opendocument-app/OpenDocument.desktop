/*
  A cell that is still being typed in is a change that the page has not told of
  yet. Nothing that takes the page away may lose it: a save, a close, a reload.
*/
import { beforeEach, expect, test } from 'vitest';

import { FILE, useApp } from './app.mjs';

const app = useApp();
const { pane, menu } = app;

beforeEach(async () => {
  await menu('edit-mode');
  await pane('[data-viewer-pen][aria-pressed=true]').waitFor();
}, 60_000);

const fake = (name) => app.page.evaluate((key) => window.fake[key], name);
const answerWith = (values) => app.page.evaluate((v) => void Object.assign(window.fake, v), values);

/** Types into a cell, and leaves it open. */
async function typeInCell(text) {
  await pane('iframe').click({ position: { x: 110, y: 70 } });
  await app.page.keyboard.type(text);
}

/** The document on the disk, as the engine renders it. A text, because vitest
    rewrites the `import()` of a function. */
const saved = () =>
  app.page.evaluate(`(async () => {
    const { WasmBackend } = await import('/src/core/wasm-backend.ts');
    const engine = new WasmBackend();
    await engine.load();
    const doc = await engine.open(window.fake.disk['${FILE}'].bytes.slice(), { name: '${FILE}' });
    const { html } = await doc.render(0);
    engine.stop();
    return html;
  })()`);

test('a save takes it', async () => {
  await typeInCell('88123');
  await menu('save');
  await expect.poll(() => fake('writes'), { timeout: 20_000 }).toEqual([FILE]);
  expect(await saved()).toContain('88123');
}, 60_000);

test('a close asks first, and a cancel keeps it', async () => {
  await typeInCell('77123');
  await menu('close-document');
  await expect.poll(() => fake('questions'), { timeout: 20_000 }).toBe(1);
  await pane('iframe').waitFor();
  await menu('save');
  await expect.poll(() => fake('writes'), { timeout: 20_000 }).toEqual([FILE]);
  expect(await saved()).toContain('77123');
}, 60_000);

test('a close that saves takes it', async () => {
  await answerWith({ answer: 'Save' });
  await typeInCell('66123');
  await menu('close-document');
  await expect.poll(() => fake('writes'), { timeout: 20_000 }).toEqual([FILE]);
  await app.page.locator('[data-active] iframe').waitFor({ state: 'detached' });
  expect(await saved()).toContain('66123');
}, 60_000);

test('a reload for another colour scheme waits for it', async () => {
  const frame = await pane('iframe').elementHandle();
  await typeInCell('55123');
  await menu('darken');
  await pane('[data-viewer-alert]').filter({ hasText: 'next document' }).waitFor();
  expect(await frame.evaluate((el) => el.isConnected)).toBe(true);
  await menu('save');
  await expect.poll(() => fake('writes'), { timeout: 20_000 }).toEqual([FILE]);
  expect(await saved()).toContain('55123');
}, 60_000);

test('a save says why it leaves out a formula', async () => {
  await typeInCell('=SUM(A1');
  await menu('save');
  await pane('[data-viewer-alert]').filter({ hasText: 'formula does not parse' }).waitFor();
}, 60_000);
