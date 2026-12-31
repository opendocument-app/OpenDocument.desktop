/*
  A cell that is still being typed in is a change that the page has not told of
  yet. Nothing that takes the page away may lose it: a save, a close, a reload.

  Runs the frontend in the Chrome of the computer, with a fake Rust side.
*/
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';

import { fakeTauri } from './fake-tauri.js';

const FILE = '/documents/two-sheets.ods';
const root = resolve(import.meta.dirname, '../..');
const bytes = readFileSync(resolve(root, 'test/documents/two-sheets.ods')).toString('base64');

let server, browser, page;

beforeAll(async () => {
  server = await createServer({ root, server: { port: 0, strictPort: false, hmr: false }, logLevel: 'error' });
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome' });
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

beforeEach(async () => {
  page = await browser.newPage();
  page.setDefaultTimeout(20_000);
  await page.addInitScript(fakeTauri, { [FILE]: bytes });
  await page.goto(server.resolvedUrls.local[0]);
  await shown();
  await menu('edit-mode');
  await pane('[data-viewer-pen][aria-pressed=true]').waitFor();
}, 60_000);
afterEach(() => page?.close());

const pane = (selector) => page.locator('[data-active]').locator(selector);
const menu = (id) => page.evaluate((item) => window.fake.emit('menu', item), id);
const fake = (name) => page.evaluate((key) => window.fake[key], name);
const answerWith = (values) => page.evaluate((v) => void Object.assign(window.fake, v), values);

/** The document is on the screen, and its page is ready. */
async function shown() {
  await pane('iframe').waitFor();
  await pane('[data-viewer-zoom]').waitFor();
  await page.waitForFunction(() => window.fake.title.includes('two-sheets.ods'));
}

/** Types into a cell, and leaves it open. */
async function typeInCell(text) {
  await pane('iframe').click({ position: { x: 110, y: 70 } });
  await page.keyboard.type(text);
}

/** The document on the disk, as the engine renders it. A text, because vitest
    rewrites the `import()` of a function. */
const saved = () =>
  page.evaluate(`(async () => {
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
  await page.locator('[data-active] iframe').waitFor({ state: 'detached' });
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
