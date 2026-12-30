/*
  The edit strip in one row, every group opened out, where it fits. Where it
  does not, groups close into their buttons, one at a time, until it does. A
  group button swaps the row for that group's tools and a way back.
*/
import { controlsOf, keepFocus } from './controls';

/** The first one closes first. */
const COLLAPSE = ['draw', 'insert', 'list', 'slide', 'table', 'lines', 'text'];

export function createStripLayout(root: HTMLElement) {
  const { find, all } = controlsOf(root);
  const strip = find('strip');
  const tools = find('tools');
  const backBtn = find<HTMLButtonElement>('back');
  const groupBtns = all<HTMLButtonElement>('group');
  const grouped = all('in');
  /** What a group has only where it is opened out. */
  const wide = all('wide');

  let openGroup: string | null = null;

  function layOut() {
    if (strip.hidden) return;
    const groups = new Set<string>();
    for (const el of grouped) if (!el.closest('[hidden]')) groups.add(el.dataset.viewerIn ?? '');

    const closed = new Set<string>();
    const apply = (open: string | null) => {
      const shown = (group: string) => (open === null ? !closed.has(group) : group === open);
      for (const el of grouped) el.style.display = shown(el.dataset.viewerIn ?? '') ? '' : 'none';
      for (const el of wide) {
        const group = el.dataset.viewerWide ?? '';
        el.style.display = open === null && groups.has(group) && !closed.has(group) ? '' : 'none';
      }
      for (const b of groupBtns) b.hidden = !(open === null && closed.has(b.dataset.viewerGroup ?? ''));
      backBtn.hidden = open === null;
    };
    apply(null);
    for (const group of COLLAPSE) {
      if (tools.scrollWidth <= tools.clientWidth + 1) break;
      if (!groups.has(group)) continue;
      closed.add(group);
      apply(null);
    }
    if (openGroup !== null && !closed.has(openGroup)) openGroup = null;
    if (openGroup !== null) apply(openGroup);
  }

  function open(group: string | null, fromKeyboard: boolean) {
    const from = openGroup;
    openGroup = group;
    layOut();
    if (!fromKeyboard) return;
    const next = group === null ? groupBtns.find((b) => b.dataset.viewerGroup === from) : backBtn;
    next?.focus();
  }

  keepFocus(...groupBtns, backBtn);
  for (const b of groupBtns) b.addEventListener('click', (e) => open(b.dataset.viewerGroup ?? null, e.detail === 0));
  backBtn.addEventListener('click', (e) => open(null, e.detail === 0));
  new ResizeObserver(layOut).observe(tools);

  return {
    /** Lays the strip out for the tools that show now. A closed group shows that
        its tool `armed` is on. */
    paint(armed: HTMLElement | undefined) {
      const group = armed?.closest<HTMLElement>('[data-viewer-in]')?.dataset.viewerIn;
      for (const b of groupBtns) {
        if (group && b.dataset.viewerGroup === group) b.setAttribute('aria-pressed', 'true');
        else b.removeAttribute('aria-pressed');
      }
      layOut();
    },
    reset() {
      openGroup = null;
    },
  };
}
