/*
  The list of the open documents, in a window without room for tabs.
*/
import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ viewport: { width: 700, height: 600 } });
const { pane } = app;

test('it goes with the last document', async () => {
  const list = app.page.getByRole('dialog', { name: 'Open documents' });
  await pane('[title="Open another file"]').click();
  await pane('[title="Open documents"]').click();
  await list.waitFor();
  await list.getByRole('button', { name: 'Close: two-sheets.ods' }).click();
  await list.waitFor({ state: 'hidden' });
  expect(await app.page.locator('iframe').count()).toBe(0);
  expect(await pane('[title="Open documents"]').isVisible()).toBe(false);
}, 60_000);
