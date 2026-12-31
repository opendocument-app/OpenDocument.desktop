import { expect, test } from 'vitest';

import { useApp } from './app.mjs';

const app = useApp({ file: 'sample.pptx', viewport: { width: 1200, height: 800 } });
const { pane } = app;
const isFullScreen = () => app.page.evaluate(() => document.fullscreenElement !== null);

test('its button ends it, also in full screen', async () => {
  await pane('[title="Present from this slide"]').click();
  await expect.poll(isFullScreen).toBe(true);
  const stop = pane('[aria-label="End the slide show"]');
  await stop.click();
  await stop.waitFor({ state: 'hidden' });
  await expect.poll(isFullScreen).toBe(false);
}, 60_000);
