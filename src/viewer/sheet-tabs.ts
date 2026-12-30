/*
  The tabs of a workbook, and the menu that moves or deletes the sheet shown.
  The page shows one sheet at a time (`pageLayout: single`) and turns to a tab
  on `setPage`; what it reports back as `pageChange` is what the tabs show as
  pressed, so a sheet that a search or a link turned to is pressed too. A csv
  has one sheet and no tab.
*/
import { controlsOf, keepFocus, placeAcross } from './controls';

export interface SheetTabsHost {
  turnTo(index: number): void;
  /** As `turnTo`, and the sheet counts as shown before the page confirms it. */
  select(index: number): void;
  insert(): void;
  /** Moves the sheet shown. */
  move(step: number): void;
  /** Deletes the sheet shown. */
  remove(): void;
}

export interface SheetTabsState {
  names: string[];
  /** The sheet shown, from 0. */
  current: number;
  /** Sheets can be added, moved and deleted now. */
  changeable: boolean;
}

export function createSheetTabs(root: HTMLElement, signal: AbortSignal, host: SheetTabsHost) {
  const { find, all } = controlsOf(root);
  const bar = find('sheets');
  const list = find('sheet-list');
  const newBtn = find<HTMLButtonElement>('sheet-new');
  const moreBtn = find<HTMLButtonElement>('sheet-more');
  const menu = find('sheet-menu');
  const moveBtns = all<HTMLButtonElement>('sheet-move');
  const deleteBtn = find<HTMLButtonElement>('sheet-delete');

  let state: SheetTabsState = { names: [], current: 0, changeable: false };

  /** Null for a document without sheets. */
  function paint(next: SheetTabsState | null) {
    state = next ?? { names: [], current: 0, changeable: false };
    const { names, current, changeable } = state;
    bar.hidden = !(next && (names.length > 1 || changeable));
    newBtn.hidden = moreBtn.hidden = !changeable;
    if (!changeable) closeMenu();
    if (bar.hidden) return;
    if (list.childElementCount !== names.length) list.replaceChildren(...names.map((_, i) => tabFor(i)));
    [...list.children].forEach((tab, i) => {
      tab.textContent = names[i];
      if (i === current && tab.getAttribute('aria-selected') !== 'true') reveal(tab);
      tab.setAttribute('aria-selected', String(i === current));
    });
  }

  function tabFor(index: number) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.textContent = state.names[index];
    tab.className =
      'shrink-0 rounded-md border border-transparent px-2.5 py-0.5 text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface aria-selected:border-outline-variant aria-selected:bg-surface aria-selected:text-on-surface';
    keepFocus(tab);
    tab.addEventListener('click', () => host.turnTo(index));
    // A long press on a touch screen comes as this too.
    tab.addEventListener('contextmenu', (e) => {
      if (!state.changeable) return;
      e.preventDefault();
      host.select(index);
      openMenu(tab);
    });
    return tab;
  }

  /* Only the row of tabs moves. `scrollIntoView` could move the page around it too. */
  function reveal(tab: Element) {
    const row = list.getBoundingClientRect();
    const at = tab.getBoundingClientRect();
    if (at.left < row.left) list.scrollLeft -= row.left - at.left;
    else if (at.right > row.right) list.scrollLeft += at.right - row.right;
  }

  /* Above the tab or the arrow it is opened from. */
  function openMenu(from: HTMLElement) {
    menu.hidden = false;
    moreBtn.setAttribute('aria-expanded', 'true');
    for (const b of moveBtns) {
      const to = state.current + Number(b.dataset.viewerSheetMove);
      b.disabled = to < 0 || to >= state.names.length;
    }
    deleteBtn.disabled = state.names.length < 2;
    const at = from.getBoundingClientRect();
    menu.style.bottom = `${window.innerHeight - at.top + 4}px`;
    placeAcross(menu, at.left);
  }

  function closeMenu() {
    menu.hidden = true;
    moreBtn.setAttribute('aria-expanded', 'false');
  }

  /* After an entry of the menu. The keyboard goes back to the arrow. */
  function closeAfter(press: MouseEvent) {
    closeMenu();
    if (press.detail === 0) moreBtn.focus();
  }

  keepFocus(newBtn, moreBtn, ...moveBtns, deleteBtn);
  newBtn.addEventListener('click', () => host.insert());
  moreBtn.addEventListener('click', (e) => {
    if (menu.hidden) openMenu(moreBtn);
    else closeMenu();
    if (e.detail === 0) menu.querySelector<HTMLButtonElement>('button:enabled')?.focus();
  });
  for (const b of moveBtns) {
    b.addEventListener('click', (e) => {
      closeAfter(e);
      host.move(Number(b.dataset.viewerSheetMove));
    });
  }
  deleteBtn.addEventListener('click', (e) => {
    closeAfter(e);
    host.remove();
  });
  document.addEventListener('mousedown', (e) => {
    const target = e.target as Node;
    if (!menu.contains(target) && !moreBtn.contains(target)) closeMenu();
  }, { signal });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    closeMenu();
    moreBtn.focus();
  }, { signal });
  window.addEventListener('resize', closeMenu, { signal });

  return { paint, isMenuOpen: () => !menu.hidden, closeMenu };
}
