import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ file: 'sample.pptx', viewport: { width: 1200, height: 800 } });
const { pane, menu } = app;

test('quick steps all count, also where the page confirms them late', async () => {
  await app.page.evaluate(() => {
    const late = new WeakSet();
    window.addEventListener('message', (event) => {
      if (late.has(event) || !String(event.data).includes('zoomChange')) return;
      event.stopImmediatePropagation();
      const again = new MessageEvent('message', { data: event.data, source: event.source });
      late.add(again);
      setTimeout(() => window.dispatchEvent(again), 120);
    }, true);
  });
  const label = pane('[data-viewer-zoom-level]');
  await expect.poll(() => label.textContent()).toBe('100%');
  for (let step = 0; step < 5; step++) {
    await menu('zoom-in');
    await app.page.waitForTimeout(50);
  }
  await expect.poll(() => label.textContent()).toBe('305%');
  await app.page.waitForTimeout(300);
  expect(await label.textContent()).toBe('305%');

  await menu('zoom-in');
  await menu('zoom-fit');
  await app.page.waitForTimeout(300);
  expect(await label.textContent()).toBe('100%');
}, 60_000);
