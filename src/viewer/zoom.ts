/*
  The zoom of the page: the two buttons, and the label between them, which goes
  back to the size that fits.
*/
import { controlsOf } from './controls';
import type { Page } from './page';

const MIN = 0.25;
const MAX = 4;
const STEP = 1.25;

export function createZoom(root: HTMLElement, page: Page) {
  const { find } = controlsOf(root);
  const bar = find('zoom');
  const outBtn = find<HTMLButtonElement>('zoom-out');
  const inBtn = find<HTMLButtonElement>('zoom-in');
  const label = find<HTMLButtonElement>('zoom-level');

  let current = 1;

  /** The zoom of the page, or null without one. */
  function show(zoom: number | null) {
    bar.hidden = zoom === null;
    if (zoom === null) return;
    current = zoom;
    label.textContent = `${Math.round(zoom * 100)}%`;
    outBtn.disabled = zoom <= MIN;
    inBtn.disabled = zoom >= MAX;
  }

  /* The label follows at once, so quick presses each take a step; the page's
     `zoomChange` confirms it. */
  function zoomBy(factor: number) {
    // The menu asks also where no page is.
    if (bar.hidden) return;
    const zoom = Math.min(MAX, Math.max(MIN, current * factor));
    show(zoom);
    page.call('setZoom', zoom);
  }

  const zoomIn = () => zoomBy(STEP);
  const zoomOut = () => zoomBy(1 / STEP);
  const fit = () => page.call('resetZoom');

  inBtn.addEventListener('click', zoomIn);
  outBtn.addEventListener('click', zoomOut);
  label.addEventListener('click', fit);

  return { show, zoomIn, zoomOut, fit };
}
