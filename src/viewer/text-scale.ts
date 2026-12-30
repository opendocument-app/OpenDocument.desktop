/*
  The size of the text for reading: a popup with ten steps, the same in every
  app. It changes what is shown, never the sizes in the file. The size the
  reader picks is kept for every text document.
*/
import { preference } from '../preferences';
import { controlsOf, placeAcross } from './controls';

const STEPS = [0.75, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, 3];

const kept = preference('odr-text-scale', 1, (value) => STEPS.includes(value));

/** The size the next text document opens at: the one picked last, or 1. */
export const keptTextScale = () => kept.get();

/* The step next to `scale`, or undefined past the last one. A size between two
   steps goes to the nearer one in that direction. */
function stepFrom(scale: number, direction: number) {
  return direction < 0 ? STEPS.findLast((s) => s < scale - 0.001) : STEPS.find((s) => s > scale + 0.001);
}

/** `apply` gives the page a size that the reader picked. */
export function createTextScale(root: HTMLElement, signal: AbortSignal, apply: (scale: number) => void) {
  const { find, all } = controlsOf(root);
  const openBtn = find<HTMLButtonElement>('scale-open');
  const popup = find('scale');
  const stepBtns = all<HTMLButtonElement>('scale-step');
  const level = find('scale-level');

  /** 1 is the size the document states; null where it has no text size. */
  let scale: number | null = null;

  function paint() {
    openBtn.hidden = scale === null;
    level.textContent = `${Math.round((scale ?? 1) * 100)}%`;
    for (const b of stepBtns) b.disabled = stepFrom(scale ?? 1, Number(b.dataset.viewerScaleStep)) === undefined;
  }

  /* The popup shows the size at once, so quick presses each take a step; the
     page confirms it. */
  function pick(size: number) {
    scale = size;
    paint();
    apply(size);
    kept.set(size);
  }

  /** The next size that way. Nothing where the document has no text size. */
  function step(direction: number) {
    if (scale === null) return;
    const next = stepFrom(scale, direction);
    if (next !== undefined) pick(next);
  }

  /* Under its button, at the button's right edge and inside the window. */
  function open() {
    popup.hidden = false;
    openBtn.setAttribute('aria-expanded', 'true');
    const at = openBtn.getBoundingClientRect();
    popup.style.top = `${at.bottom + 4}px`;
    placeAcross(popup, at.right - popup.offsetWidth);
  }

  function close() {
    popup.hidden = true;
    openBtn.setAttribute('aria-expanded', 'false');
  }

  openBtn.addEventListener('click', () => (popup.hidden ? open() : close()));
  for (const b of stepBtns) b.addEventListener('click', () => step(Number(b.dataset.viewerScaleStep)));
  level.addEventListener('click', () => pick(1));

  // A press outside closes it, and so do Escape, a scroll and a new window size.
  // A press in the document is the viewer's to report.
  document.addEventListener('mousedown', (e) => {
    const target = e.target as Node;
    if (!popup.hidden && !popup.contains(target) && !openBtn.contains(target)) close();
  }, { signal });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || popup.hidden) return;
    close();
    openBtn.focus();
  }, { signal });
  window.addEventListener('scroll', close, { capture: true, passive: true, signal });
  window.addEventListener('resize', close, { signal });

  return {
    /** The size the page has, or null for a document without one. */
    show(size: number | null) {
      scale = size;
      paint();
    },
    /** A narrow bar has no room for the button beside the tools of the editor. */
    setCompact: (on: boolean) => void openBtn.classList.toggle('max-sm:hidden', on),
    step,
    isOpen: () => !popup.hidden,
    close,
  };
}
