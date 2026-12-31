/*
  The zoom of the page: the two buttons, and the label between them, which goes
  back to the size that fits.
*/
import { controlsOf } from './controls';
import type { DocumentFrame } from './document-frame';

const MIN = 0.25;
const MAX = 4;
const STEP = 1.25;

export function createZoom(root: HTMLElement, frame: DocumentFrame) {
  const { find } = controlsOf(root);
  const bar = find('zoom');
  const outBtn = find<HTMLButtonElement>('zoom-out');
  const inBtn = find<HTMLButtonElement>('zoom-in');
  const label = find<HTMLButtonElement>('zoom-level');

  /** The zoom of the page, or null without one. */
  function show(zoom: number | null) {
    bar.hidden = zoom === null;
    if (zoom === null) return;
    label.textContent = `${Math.round(zoom * 100)}%`;
    outBtn.disabled = zoom <= MIN;
    inBtn.disabled = zoom >= MAX;
  }

  /* From where the page is, so quick presses each take a step. */
  function zoomBy(factor: number) {
    // The menu asks also where no page is.
    if (bar.hidden) return;
    frame.inTurn(async () => {
      const zoom = (await frame.ask('getZoom')) * factor;
      frame.call('setZoom', Math.min(MAX, Math.max(MIN, zoom)));
    });
  }

  const zoomIn = () => zoomBy(STEP);
  const zoomOut = () => zoomBy(1 / STEP);
  const fit = () => frame.inTurn(async () => frame.call('resetZoom'));

  inBtn.addEventListener('click', zoomIn);
  outBtn.addEventListener('click', zoomOut);
  label.addEventListener('click', fit);

  return { show, zoomIn, zoomOut, fit };
}
