/*
  A drag that moves an item of a list to another place in it. A mouse picks the
  item up as it moves, a finger by a longer press, since a finger that moves at
  once scrolls. A line shows the gap.
*/
import { element } from './elements';

/** The press that picks an item up on a touch screen, in milliseconds. */
const HOLD = 450;
/** How far a mouse moves before it does, in css pixels. */
const SLACK = 6;
/** How near to an edge the list scrolls along, in css pixels. */
const EDGE = 48;

export interface ReorderHost {
  /** The items, in order. */
  items(): HTMLElement[];
  picked(): void;
  move(from: number, to: number): void;
}

export function createReorder(list: HTMLElement, host: ReorderHost) {
  let drag: { from: number; gap: number; line: HTMLElement } | null = null;
  let dropped = false;
  /** Lets go of the press before, which is no drag yet. */
  let letGo = () => {};

  /** A press on the button of `item`, which can become a drag. */
  function press(item: HTMLElement, down: PointerEvent) {
    dropped = false;
    if (drag || down.button !== 0) return;
    letGo();
    const { clientX: x, clientY: y, pointerId } = down;
    const touch = down.pointerType === 'touch';
    let at = { x, y };
    let frame = 0;

    const start = () => {
      const from = host.items().indexOf(item);
      if (from < 0) return stop();
      const line = element('span', 'pointer-events-none absolute z-10 rounded-full bg-primary');
      list.append(line);
      drag = { from, gap: from, line };
      item.classList.add('opacity-50');
      host.picked();
      roll();
    };
    const timer = touch ? window.setTimeout(start, HOLD) : 0;

    /* Near an edge the list scrolls along. */
    const roll = () => {
      if (!drag) return;
      const box = list.getBoundingClientRect();
      const [top, bottom] = [box.top + EDGE, box.bottom - EDGE];
      const by = at.y < top ? at.y - top : at.y > bottom ? at.y - bottom : 0;
      if (by) list.scrollTop += Math.max(-EDGE, Math.min(EDGE, by)) / 4;
      aim(at.x, at.y);
      frame = requestAnimationFrame(roll);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      at = { x: e.clientX, y: e.clientY };
      if (drag || Math.hypot(at.x - x, at.y - y) <= SLACK) return;
      if (touch) stop();
      else start();
    };
    const hold = (e: TouchEvent) => {
      if (drag) e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const done = drag;
      stop();
      if (!done) return;
      dropped = true;
      setTimeout(() => (dropped = false));
      const to = done.gap > done.from ? done.gap - 1 : done.gap;
      if (to !== done.from) host.move(done.from, to);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !drag) return;
      e.stopPropagation();
      stop();
    };
    const listening = new AbortController();
    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      listening.abort();
      drag?.line.remove();
      drag = null;
      item.classList.remove('opacity-50');
    };
    letGo = stop;
    const { signal } = listening;
    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', up, { signal });
    window.addEventListener('pointercancel', stop, { signal });
    window.addEventListener('keydown', key, { capture: true, signal });
    list.addEventListener('touchmove', hold, { passive: false, signal });
    if (!touch) down.preventDefault();
    (down.currentTarget as HTMLElement).focus({ preventScroll: true });
  }

  /* The gap nearest to the pointer: beside an item where they stand in rows,
     and else above or below it. */
  function aim(x: number, y: number) {
    const boxes = host.items().map((item) => item.getBoundingClientRect());
    if (!drag || !boxes.length) return;
    const rows = boxes.length > 1 && Math.abs(boxes[0].top - boxes[1].top) < 2;
    const away = boxes.map((b) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)));
    const best = away.indexOf(Math.min(...away));
    const b = boxes[best];
    const rtl = getComputedStyle(list).direction === 'rtl';
    const after = rows ? (x > (b.left + b.right) / 2) !== rtl : y > (b.top + b.bottom) / 2;
    drag.gap = best + (after ? 1 : 0);
    const box = list.getBoundingClientRect();
    const left = b.left - box.left + list.scrollLeft;
    const top = b.top - box.top + list.scrollTop;
    const place = rows
      ? { left: left + (after !== rtl ? b.width + 4 : -7), top, width: 3, height: b.height }
      : { left, top: top + (after ? b.height + 2 : -5), width: b.width, height: 3 };
    for (const [side, size] of Object.entries(place)) drag.line.style.setProperty(side, `${size}px`);
  }

  return {
    press,
    isOn: () => drag !== null,
    /** The click that comes with the end of a drag is none. */
    hasDropped: () => dropped,
  };
}
