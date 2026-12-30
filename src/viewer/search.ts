/*
  The search strip. The page searches and marks the hits; the strip has the
  text, the count and the way to the next hit.
*/
import { controlsOf } from './controls';
import type { Page, SearchChangeDetail } from './page';

const NO_HITS: SearchChangeDetail = { count: 0, current: -1, complete: true };

/** The quiet time after a key before the search starts. */
const QUIET_MS = 200;

export function createSearch(root: HTMLElement, page: Page) {
  const { find } = controlsOf(root);
  const openBtn = find<HTMLButtonElement>('find-open');
  const strip = find('find');
  const input = find<HTMLInputElement>('find-text');
  const count = find('find-count');
  const previousBtn = find<HTMLButtonElement>('find-previous');
  const nextBtn = find<HTMLButtonElement>('find-next');

  let offered = false;
  let timer: number | undefined;

  function open() {
    if (!offered) return;
    window.clearTimeout(timer);
    strip.hidden = false;
    openBtn.setAttribute('aria-expanded', 'true');
    input.focus();
    input.select();
  }

  function close() {
    window.clearTimeout(timer);
    strip.hidden = true;
    openBtn.setAttribute('aria-expanded', 'false');
    if (input.value) page.call('resetSearch');
    input.value = '';
    paintHits(NO_HITS);
  }

  function start() {
    window.clearTimeout(timer);
    if (input.value) page.call('search', input.value);
    else page.call('resetSearch');
  }

  /** The next hit, or the one before for a negative step. */
  function step(by: number) {
    window.clearTimeout(timer);
    if (input.value) page.call(by > 0 ? 'searchNext' : 'searchPrevious', input.value);
    else page.call('resetSearch');
  }

  /** What the page says of the search under way. */
  function paintHits({ count: total, current, complete }: SearchChangeDetail) {
    previousBtn.disabled = nextBtn.disabled = total === 0;
    if (!input.value) count.textContent = '';
    else if (total === 0) count.textContent = complete ? 'No hits' : 'Searching…';
    else count.textContent = `${current + 1} of ${total.toLocaleString()}${complete ? '' : '…'}`;
  }

  openBtn.addEventListener('click', () => (strip.hidden ? open() : close()));
  find('find-close').addEventListener('click', close);
  previousBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(start, QUIET_MS);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
      page.focus();
    }
  });

  return {
    /** Whether the page can search. A page that is new has lost the hits, so
        the search runs again. */
    offer(on: boolean) {
      offered = on;
      openBtn.hidden = !on;
      if (!on) close();
      else if (!strip.hidden && input.value) start();
    },
    isOffered: () => offered,
    isOpen: () => !strip.hidden,
    open,
    close,
    /** As `step`, where there is a search. */
    next(by: number) {
      if (offered && input.value) step(by);
    },
    paintHits,
  };
}
