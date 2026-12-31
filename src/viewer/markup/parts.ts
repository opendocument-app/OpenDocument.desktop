/*
  The markup for the parts of a document: the tabs of the sheets under it, and
  the overview beside it. Both have a menu.
*/
import { icon } from '../icons';
import { round } from './common';

/* The sheets of a workbook under the document, one shown at a time. While the
   pen is down the row also takes a new sheet, and the arrow opens the menu that
   moves or deletes the sheet shown, as a right click on a tab does. */
export function sheets() {
  const row =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-container disabled:opacity-40 disabled:hover:bg-transparent';
  return `
<div
  data-viewer-sheets
  hidden
  class="flex shrink-0 items-center gap-1 border-t border-outline-variant bg-surface-container px-3 py-1 sm:px-4"
>
  <div data-viewer-sheet-list role="tablist" aria-label="Sheets" class="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"></div>
  <button
    data-viewer-sheet-more
    hidden
    type="button"
    title="Sheet options"
    aria-label="Sheet options"
    aria-haspopup="menu"
    aria-expanded="false"
    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface"
  >
    ${icon('chevron', 'h-3.5 w-3.5 rotate-180')}
  </button>
  <button
    data-viewer-sheet-new
    hidden
    type="button"
    title="New sheet"
    aria-label="New sheet"
    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface"
  >
    ${icon('plus', 'h-4 w-4')}
  </button>
</div>
<div
  data-viewer-sheet-menu
  hidden
  role="menu"
  aria-label="Sheet options"
  class="fixed z-50 w-52 rounded-xl border border-outline-variant bg-surface p-1.5 text-on-surface shadow-lg"
>
  <button data-viewer-sheet-move="-1" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4 rotate-90')}Move sheet left
  </button>
  <button data-viewer-sheet-move="1" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4 -rotate-90')}Move sheet right
  </button>
  <button data-viewer-sheet-delete role="menuitem" type="button" class="${row}">
    ${icon('sheetDelete', 'h-4 w-4')}Delete sheet
  </button>
</div>`;
}

/* The pages of a pdf, the slides of a presentation or the sheets of a workbook,
   beside the document, or over it in a narrow window. The viewer sets the title
   and picks the entries of the menu; see `overview.ts`. */
export function overview() {
  return `
  <aside
    data-viewer-overview
    hidden
    class="fixed inset-0 z-40 flex select-none flex-col bg-surface-container text-on-surface in-data-beside:static in-data-beside:z-auto in-data-beside:w-52 in-data-beside:shrink-0 in-data-beside:border-r in-data-beside:border-outline-variant"
  >
    <div class="flex shrink-0 items-center gap-2 px-4 py-2.5 in-data-beside:px-3 in-data-beside:py-2">
      <h2 data-viewer-overview-title class="min-w-0 flex-1 truncate text-sm font-medium"></h2>
      <span data-viewer-overview-history hidden class="flex items-center gap-1 in-data-beside:hidden">
        <button data-viewer-undo type="button" disabled title="Undo" aria-label="Undo" class="${round}">
          ${icon('undo', 'h-4 w-4')}
        </button>
        <button data-viewer-redo type="button" disabled title="Redo" aria-label="Redo" class="${round}">
          ${icon('redo', 'h-4 w-4')}
        </button>
      </span>
      <button data-viewer-overview-close type="button" title="Close" aria-label="Close" class="${round}">
        ${icon('close', 'h-4 w-4')}
      </button>
    </div>
    <ol
      data-viewer-overview-list
      class="relative grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 overflow-y-auto px-3 pb-4 in-data-beside:grid-cols-1 in-data-beside:px-2"
    >
    </ol>
  </aside>`;
}

export function overviewMenu() {
  const row =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-container disabled:opacity-40 disabled:hover:bg-transparent';
  return `
<div
  data-viewer-overview-menu
  hidden
  role="menu"
  class="fixed z-50 w-52 rounded-xl border border-outline-variant bg-surface p-1.5 text-on-surface shadow-lg"
>
  <button data-viewer-part="turn" role="menuitem" type="button" class="${row}">
    ${icon('pageRotate', 'h-4 w-4')}<span></span>
  </button>
  <button data-viewer-part="new" role="menuitem" type="button" class="${row}">
    ${icon('pageAdd', 'h-4 w-4')}<span></span>
  </button>
  <button data-viewer-part="up" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4 rotate-180')}<span></span>
  </button>
  <button data-viewer-part="down" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4')}<span></span>
  </button>
  <button data-viewer-part="delete" role="menuitem" type="button" class="${row}">
    ${icon('pageDelete', 'h-4 w-4')}<span></span>
  </button>
</div>`;
}
