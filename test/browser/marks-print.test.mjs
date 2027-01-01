import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ file: 'sample.pdf', viewport: { width: 1200, height: 800 } });

test('a pdf prints', async () => {
  await app.menu('print');
  await expect.poll(() => app.page.evaluate(() => window.fake.prints.length), { timeout: 20_000 }).toBe(1);
  expect(await app.page.evaluate(() => window.fake.prints[0])).toContain('odr-page');
}, 60_000);
