/*
  The overview: every page of a pdf, every slide of a presentation, or every
  sheet of a workbook, beside the document in a wide window and over it on a
  phone. A press goes there. Where the document takes page changes, each part
  has a menu, and a drag moves it.

  A picture is the part as the engine renders it, in a frame that runs nothing,
  so there is no second renderer. Only the parts near the visible ones have a
  picture. A part without one shows its number on a blank sheet.
*/
import { controlsOf, onPressOutside, placeAcross } from './controls';
import { element } from './elements';
import { createReorder } from './reorder';

export interface Part {
  /** Tells this part from the others, and stays with it through a move. */
  key: string;
  /** What `picture` takes, or null where there is nothing to draw. */
  picture: number | null;
  name?: string;
  width: number;
  height: number;
  /** Degrees, clockwise. */
  turn: number;
  /** The document keeps at least one part that is not added here. */
  own: boolean;
}

export type Change = 'turn' | 'new' | 'up' | 'down' | 'delete';

export interface OverviewHost {
  /** The markup of one part, `PICTURE_WIDTH` wide. */
  picture(index: number): Promise<string>;
  go(index: number): void;
  change(what: Change, index: number): void;
  move(from: number, to: number): void;
  opened(on: boolean): void;
  label(index: number): string;
}

/** The width a picture is rendered at, in css pixels. */
export const PICTURE_WIDTH = 180;
/** How far a part may be from the visible ones and still have a picture. */
const NEAR = '400px';
/** The width from which it stands beside the document, in css pixels. */
const BESIDE = 640;

interface Card {
  part: Part;
  item: HTMLElement;
  open: HTMLButtonElement;
  more: HTMLButtonElement;
  paper: HTMLElement | null;
  number: HTMLElement;
  frame: HTMLIFrameElement | null;
  html: string;
  near: boolean;
  /** The picture is older than the document. */
  stale: boolean;
}

/** `signal` ends what it hears outside of the root, and what it watches. */
export function createOverview(root: HTMLElement, signal: AbortSignal, host: OverviewHost) {
  const { find, all } = controlsOf(root);
  const panel = find('overview');
  const list = find('overview-list');
  const menu = find('overview-menu');
  const closeBtn = find<HTMLButtonElement>('overview-close');
  const acts = all<HTMLButtonElement>('part');

  let cards: Card[] = [];
  let current = 0;
  let changeable = false;
  let options = '';
  let menuAt = -1;
  let opener: HTMLElement | null = null;

  const reorder = createReorder(list, {
    items: () => cards.map((c) => c.item),
    picked: () => showMenu(-1),
    move: host.move,
  });

  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const card = cards.find((c) => c.item === e.target);
        if (!card) continue;
        card.near = e.isIntersecting;
        if (!card.near) drop(card);
      }
      void draw();
    },
    { root: list, rootMargin: NEAR },
  );
  const resized = new ResizeObserver(() => cards.forEach(fit));
  resized.observe(list);

  function drop(card: Card) {
    card.frame?.remove();
    card.frame = null;
    card.html = '';
    card.stale = true;
  }

  /* One picture at a time, with a pause for the page between two. */
  let rendering = false;
  async function draw() {
    if (rendering) return;
    rendering = true;
    try {
      for (;;) {
        const card = cards.find((c) => c.near && c.stale && c.part.picture !== null);
        if (!card || panel.hidden) return;
        card.stale = false;
        let html = '';
        try {
          html = await host.picture(card.part.picture!);
        } catch (e) {
          // The number stays.
          console.warn(e);
        }
        if (html && html !== card.html && card.near && !card.stale && cards.includes(card)) show(card, html);
        await new Promise((resolve) => setTimeout(resolve));
      }
    } finally {
      rendering = false;
    }
  }

  /* The old picture stays until the new one is there. */
  function show(card: Card, html: string) {
    const frame = element('iframe', 'pointer-events-none absolute left-1/2 top-1/2 max-w-none border-0 opacity-0');
    frame.setAttribute('sandbox', '');
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    const old = card.frame;
    card.frame = frame;
    card.html = html;
    frame.addEventListener(
      'load',
      () => {
        frame.classList.remove('opacity-0');
        old?.remove();
      },
      { once: true },
    );
    frame.srcdoc = html;
    fit(card);
    card.paper?.append(frame);
  }

  const sideways = (part: Part) => part.turn % 180 !== 0;

  function fit(card: Card) {
    const { frame, paper, part } = card;
    if (!frame || !paper) return;
    const height = (PICTURE_WIDTH * part.height) / part.width;
    frame.style.width = `${PICTURE_WIDTH}px`;
    frame.style.height = `${height}px`;
    const scale = paper.clientWidth / (sideways(part) ? height : PICTURE_WIDTH);
    frame.style.transform = `translate(-50%, -50%) rotate(${part.turn}deg) scale(${scale})`;
  }

  function make(part: Part): Card {
    const item = element('li', 'group relative');
    const open = element('button');
    const number = element('span');
    let paper: HTMLElement | null = null;
    if (part.name === undefined) {
      open.className =
        'block w-full select-none rounded-lg p-1.5 text-center outline-offset-0 transition-colors hover:bg-surface aria-[current=true]:bg-surface [-webkit-touch-callout:none]';
      paper = element(
        'span',
        'relative block w-full overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-outline-variant group-has-[[aria-current=true]]:ring-2 group-has-[[aria-current=true]]:ring-primary',
      );
      number.className = 'mt-1 block text-xs tabular-nums text-on-surface-variant';
      open.append(paper, number);
    } else {
      item.classList.add('col-span-full');
      open.className =
        'block w-full select-none truncate rounded-lg px-3 py-3 pr-10 text-left text-sm transition-colors hover:bg-surface aria-[current=true]:bg-surface aria-[current=true]:font-semibold';
      open.append(number);
    }
    const more = element(
      'button',
      `absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface shadow-sm ${part.name === undefined ? 'top-2.5' : 'top-1/2 -translate-y-1/2'}`,
    );
    more.setAttribute('aria-haspopup', 'menu');
    more.innerHTML =
      '<svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
    item.append(open, more);
    const card: Card = { part, item, open, more, paper, number, frame: null, html: '', near: false, stale: true };
    open.addEventListener('click', () => {
      if (!reorder.hasDropped()) host.go(cards.indexOf(card));
    });
    more.addEventListener('click', (e) => showMenu(cards.indexOf(card), more, e.detail === 0));
    item.addEventListener('contextmenu', (e) => {
      if (!changeable) return;
      e.preventDefault();
      if (!reorder.isOn()) showMenu(cards.indexOf(card), more, false);
    });
    open.addEventListener('pointerdown', (e) => {
      if (changeable) reorder.press(item, e);
    });
    observer.observe(item);
    return card;
  }

  function paint(card: Card, i: number) {
    const { part, open, more, paper, number } = card;
    open.setAttribute('aria-label', part.name ?? host.label(i));
    open.setAttribute('aria-current', String(i === current));
    more.setAttribute('aria-label', `${options}: ${part.name ?? host.label(i)}`);
    more.title = options;
    more.hidden = !changeable;
    number.textContent = part.name ?? (i + 1).toLocaleString(document.documentElement.lang || undefined);
    if (paper) {
      paper.style.aspectRatio = sideways(part) ? `${part.height} / ${part.width}` : `${part.width} / ${part.height}`;
    }
    fit(card);
  }

  /** What the overview shows, in order. `fresh` says that a picture may have
      changed under the same key. */
  function update(parts: Part[], fresh = false) {
    const old = new Map(cards.map((c) => [c.part.key, c]));
    cards = parts.map((part) => {
      const card = old.get(part.key);
      if (!card || (card.part.name === undefined) !== (part.name === undefined)) return make(part);
      old.delete(part.key);
      card.stale ||= fresh || card.part.picture !== part.picture;
      card.part = part;
      return card;
    });
    for (const gone of old.values()) {
      observer.unobserve(gone.item);
      gone.item.remove();
    }
    // Only what is out of place moves: a frame that moves loads again.
    cards.forEach((card, i) => {
      if (list.children[i] !== card.item) list.insertBefore(card.item, list.children[i] ?? null);
    });
    cards.forEach(paint);
    showMenu(-1);
    void draw();
  }

  function setCurrent(index: number, reveal = true) {
    current = index;
    cards.forEach((c, i) => c.open.setAttribute('aria-current', String(i === index)));
    if (reveal && !panel.hidden && !reorder.isOn()) cards[index]?.item.scrollIntoView({ block: 'nearest' });
  }

  function setChangeable(on: boolean) {
    if (on === changeable) return;
    changeable = on;
    cards.forEach(paint);
    if (!on) showMenu(-1);
  }

  function showMenu(index: number, from?: HTMLElement, byKey = false) {
    const same = index >= 0 && index === menuAt;
    menuAt = same ? -1 : index;
    menu.hidden = menuAt < 0;
    if (menuAt < 0 || !from) return;
    const own = cards.filter((c) => c.part.own).length;
    for (const b of acts) {
      const what = b.dataset.viewerPart;
      if (what === 'up') b.disabled = menuAt === 0;
      if (what === 'down') b.disabled = menuAt === cards.length - 1;
      if (what === 'delete') b.disabled = own < 2 && cards[menuAt].part.own;
    }
    const at = from.getBoundingClientRect();
    const below = at.bottom + 4 + menu.offsetHeight < window.innerHeight;
    menu.style.top = `${below ? at.bottom + 4 : Math.max(8, at.top - 4 - menu.offsetHeight)}px`;
    placeAcross(menu, at.left);
    if (byKey) menu.querySelector<HTMLButtonElement>('button:enabled:not([hidden])')?.focus();
  }

  for (const b of acts) {
    b.addEventListener('click', () => {
      const index = menuAt;
      const back = cards[index]?.more;
      showMenu(-1);
      back?.focus();
      if (index >= 0) host.change(b.dataset.viewerPart as Change, index);
    });
  }

  /* Beside the document where that leaves it room, and else over it. What
     counts is the place of the document, which can be half of the window. */
  const room = panel.parentElement!;
  const measure = () => room.toggleAttribute('data-beside', room.clientWidth >= BESIDE);
  const roomResized = new ResizeObserver(measure);
  roomResized.observe(room);
  signal.addEventListener('abort', () => {
    for (const o of [observer, resized, roomResized]) o.disconnect();
  });

  /** On a phone it covers the document. */
  const covers = () => !measure();

  function open(from: HTMLElement | null) {
    if (!panel.hidden) return;
    opener = from;
    panel.hidden = false;
    host.opened(true);
    if (covers()) closeBtn.focus();
  }

  function close(focus = true) {
    if (panel.hidden) return;
    showMenu(-1);
    panel.hidden = true;
    for (const card of cards) {
      observer.unobserve(card.item);
      card.item.remove();
    }
    cards = [];
    host.opened(false);
    if (focus) opener?.focus();
  }

  closeBtn.addEventListener('click', () => close());
  const keyed = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    if (!menu.hidden) {
      const back = cards[menuAt]?.more;
      showMenu(-1);
      back?.focus();
    } else if (panel.contains(document.activeElement)) {
      close();
    }
  };
  onPressOutside(() => [menu, ...cards.map((c) => c.more)], () => showMenu(-1), signal);
  document.addEventListener('keydown', keyed, { signal });
  list.addEventListener('scroll', () => showMenu(-1), { passive: true });

  return {
    isOpen: () => !panel.hidden,
    covers,
    open,
    close,
    update,
    setCurrent,
    setChangeable,
    hideMenu: () => showMenu(-1),
    /** What the menu of a part is called. */
    setOptions: (name: string) => {
      options = name;
    },
  };
}
