/*
  The tabs of the open documents, in the bar where the name was. Where there is
  no room for all, a button with their number opens the list. A tab that is
  dragged out of the bar becomes a window.
*/
import { closeButton, element, iconButton, unsavedDot } from './elements';
import { toneOf } from './markup/formats';

/** The least width of a tab. */
const TAB = 120;
/** How far from the bar a tab is dropped to become a window. */
const OUT = 40;

/** What a tab and the list show of a document. */
export interface TabDocument {
  name: string;
  path: string | null;
  dirty: boolean;
  /** When it was last in front. */
  seen: number;
}

export interface OpenDocuments<T extends TabDocument> {
  /** In the order they opened in. */
  docs: T[];
  /** The one last touched; null while the start screen shows. */
  active: T | null;
  /** Those on the screen: none, one, or two side by side. */
  shown: T[];
  /** The window has room for tabs. */
  wide: boolean;
}

export interface TabBarHost<T extends TabDocument> {
  documents(): OpenDocuments<T>;
  show(doc: T): void;
  close(doc: T): void;
  /** A window of its own for the document, at a place on the screen. */
  moveOut(doc: T, at: [number, number]): void;
  /** Two side by side, or one again. */
  split(): void;
  /** The start screen, for another document. */
  add(): void;
}

const ROUND =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline transition-colors hover:bg-surface aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary';

export function createTabBar<T extends TabDocument>(host: TabBarHost<T>) {
  const bar = element('div', 'flex min-w-0 flex-1 items-center justify-end gap-1');
  const tabs = element('div', 'flex min-w-0 flex-1 items-center gap-1 overflow-hidden');
  tabs.setAttribute('role', 'tablist');
  tabs.ariaLabel = 'Open documents';
  const count = element(
    'button',
    'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border border-outline px-1.5 text-xs font-semibold tabular-nums transition-colors hover:bg-surface aria-expanded:bg-surface',
  );
  count.title = 'Open documents';
  count.setAttribute('aria-haspopup', 'dialog');
  const splitBtn = iconButton('split', 'Side by side', ROUND);
  const addBtn = iconButton('plus', 'Open another file', ROUND);
  // Room to drag the window by, however many tabs there are.
  const grab = element('span', 'w-8 shrink-0 self-stretch');
  bar.append(tabs, grab, count, splitBtn, addBtn);

  function tabOf(doc: T, { active, shown }: OpenDocuments<T>) {
    const on = doc === active;
    const tab = element(
      'div',
      `group relative flex h-7 min-w-0 max-w-56 flex-1 items-center overflow-hidden rounded-lg transition-colors ${on ? 'bg-surface' : shown.includes(doc) ? 'bg-surface/60' : 'hover:bg-surface/60'}`,
    );
    const band = element('span', `absolute inset-x-0 top-0 h-0.5 bg-current ${toneOf(doc.name)}`);
    const button = element('button', 'flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 pr-1 text-left text-sm font-medium');
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(on));
    button.title = doc.path ?? doc.name;
    const name = element('span', 'min-w-0 truncate');
    name.textContent = doc.name;
    button.append(name);
    if (doc.dirty) button.append(unsavedDot());
    button.addEventListener('click', () => host.show(doc));
    letDrag(button, doc);
    tab.addEventListener('auxclick', (e) => {
      if (e.button === 1) host.close(doc);
    });
    const cross = closeButton(
      doc.name,
      `mr-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition ${on ? 'hover:bg-surface-container' : 'absolute right-0 bg-surface opacity-0 focus-visible:opacity-100 group-hover:opacity-100'}`,
      () => host.close(doc),
    );
    tab.append(band, button, cross);
    return tab;
  }

  /* A tab dropped away from the bar becomes a window. The name follows the
     pointer once a drop there would do so. */
  function letDrag(button: HTMLButtonElement, doc: T) {
    let ghost: HTMLElement | null = null;
    const isOut = (e: PointerEvent) =>
      e.clientY > bar.getBoundingClientRect().bottom + OUT ||
      e.clientY < -OUT ||
      e.clientX < -OUT ||
      e.clientX > window.innerWidth + OUT;
    const end = () => {
      ghost?.remove();
      ghost = null;
    };
    button.addEventListener('pointerdown', (e) => {
      if (e.button === 0) button.setPointerCapture(e.pointerId);
    });
    button.addEventListener('pointermove', (e) => {
      if (!button.hasPointerCapture(e.pointerId)) return;
      if (!isOut(e)) return end();
      if (!ghost) {
        ghost = element(
          'div',
          'pointer-events-none fixed z-50 max-w-56 truncate rounded-lg border border-outline-variant bg-surface px-3 py-1.5 text-sm font-medium shadow-lg',
        );
        ghost.textContent = doc.name;
        document.body.append(ghost);
      }
      ghost.style.left = `${e.clientX + 8}px`;
      ghost.style.top = `${e.clientY + 8}px`;
    });
    button.addEventListener('pointerup', (e) => {
      const out = button.hasPointerCapture(e.pointerId) && isOut(e);
      end();
      if (out) host.moveOut(doc, [e.screenX - 100, e.screenY - 20]);
    });
    button.addEventListener('lostpointercapture', end);
  }

  /* New tabs under a pressed pointer would take the click, or the tab that is
     dragged, away. So they wait until it is up. */
  let pressed = false;
  let waiting = false;
  tabs.addEventListener('pointerdown', () => (pressed = true));
  const up = () => {
    if (!pressed) return;
    // The click comes after it.
    window.setTimeout(() => {
      pressed = false;
      if (waiting) paint();
    });
  };
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, up);
  window.addEventListener('pointermove', (e) => {
    if (!e.buttons) up();
  });

  function paint() {
    waiting = pressed;
    if (pressed) return;
    const open = host.documents();
    const { docs, active, shown, wide } = open;
    const many = docs.length > (active ? 1 : 0);
    tabs.hidden = grab.hidden = !(wide && many);
    splitBtn.hidden = !(wide && active && docs.length > 1);
    splitBtn.setAttribute('aria-pressed', String(shown.length === 2));
    // A narrow bar has room for one of the two, and the list opens files too.
    addBtn.hidden = !active || (!wide && docs.length > 1);
    count.textContent = String(docs.length);
    count.hidden = !many;
    if (tabs.hidden) {
      tabs.replaceChildren();
      return;
    }
    const focused = tabs.contains(document.activeElement);
    const room = () => Math.max(1, Math.floor((tabs.clientWidth + 4) / (TAB + 4)));
    count.hidden = docs.length <= room();
    const fits = room();
    const some = docs.slice(0, fits);
    if (active && !some.includes(active)) some[some.length - 1] = active;
    tabs.replaceChildren(...some.map((doc) => tabOf(doc, open)));
    if (focused) tabs.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  }

  splitBtn.addEventListener('click', host.split);
  addBtn.addEventListener('click', host.add);

  return {
    /** The button that opens the list. */
    count,
    paint,
    /** Puts the bar into the pane in front, and paints it. The focus stays in it. */
    moveTo(place: Element | null) {
      // The bar loses the focus as it moves, and the tabs as they are made again.
      const focused = bar.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
      if (place && bar.parentElement !== place) place.append(bar);
      paint();
      if (focused && !bar.contains(document.activeElement)) {
        const tab = tabs.querySelector<HTMLElement>('[aria-selected=true], [role=tab]');
        const gone = tabs.contains(focused) || !bar.contains(focused) || focused.hidden;
        (gone ? (tab ?? count) : focused).focus();
      }
    },
    /** `changed` hears of a new width of the bar. */
    onResize(changed: () => void) {
      let width = 0;
      new ResizeObserver(() => {
        if (bar.clientWidth === width) return;
        width = bar.clientWidth;
        changed();
      }).observe(bar);
    },
  };
}
