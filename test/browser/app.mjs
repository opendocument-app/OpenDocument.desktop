/*
  The frontend in the Chrome of the computer, with a fake Rust side. Each test
  gets a new window with a document open, `FILE` where it asks for no other.
*/
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

import { fakeTauri } from './fake-tauri.js';

export const FILE = '/documents/two-sheets.ods';
const root = resolve(import.meta.dirname, '../..');

/** `file` is one of `test/documents/`. The other options are those of a page in
    Playwright, such as its `viewport`. */
export function useApp({ file = 'two-sheets.ods', ...options } = {}) {
  const bytes = readFileSync(resolve(root, 'test/documents', file)).toString('base64');
  let server, browser;
  const app = {
    page: null,
    /** In the pane in front. */
    pane: (selector) => app.page.locator('[data-active]').locator(selector),
    menu: (id) => app.page.evaluate((item) => window.fake.emit('menu', item), id),
  };

  beforeAll(async () => {
    server = await createServer({ root, server: { port: 0, strictPort: false, hmr: false }, logLevel: 'error' });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome' });
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
    await server?.close();
  }, 60_000);

  beforeEach(async () => {
    app.page = await browser.newPage(options);
    app.page.setDefaultTimeout(20_000);
    await app.page.addInitScript(fakeTauri, { [`/documents/${file}`]: bytes });
    await app.page.goto(server.resolvedUrls.local[0]);
    await app.pane('iframe').waitFor();
    // Its page is ready.
    await app.pane('[data-viewer-zoom]').waitFor();
    await app.page.waitForFunction((name) => window.fake.title.includes(name), file);
  }, 60_000);
  afterEach(() => app.page?.close());

  return app;
}
