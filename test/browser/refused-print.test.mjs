import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ file: 'no-print.pdf' });

test('a pdf that refuses a print does not print', async () => {
  expect(await app.pane('[data-viewer-print]').isVisible()).toBe(false);
  await app.menu('print');
  await app.pane('[data-viewer-alert]').filter({ hasText: 'does not allow printing' }).waitFor({ timeout: 10_000 });
  expect(await app.page.evaluate(() => window.fake.prints.length)).toBe(0);
}, 60_000);
