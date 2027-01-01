import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ file: 'sample.tgz' });
const { pane } = app;

test('an entry opens, and the way back leads to it', async () => {
  const entries = () => pane('iframe').contentFrame().locator('.odr-files a[href]:not([download])');
  const href = await entries().first().getAttribute('href');
  await entries().first().click();
  await pane('[data-viewer-up]').waitFor();
  await expect.poll(() => pane('[data-viewer-filename]').textContent()).toBe(href.split('/').at(-1));
  await pane('[data-viewer-up]').click();
  await expect.poll(() => pane('[data-viewer-filename]').textContent()).toBe('sample.tgz');
  await expect.poll(() => entries().first().evaluate((a) => a === document.activeElement)).toBe(true);
}, 60_000);
