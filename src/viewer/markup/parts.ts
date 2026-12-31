/*
  The markup for the parts of a document: the tabs of the sheets under it, and
  the overview beside it. Both have a menu.
*/
import { icon } from '../icons';
import { named, roundButton, undoAndRedo } from './common';

const menu = 'fixed z-50 w-52 rounded-xl border border-outline-variant bg-surface p-1.5 text-on-surface shadow-lg';
const row =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-container disabled:opacity-40 disabled:hover:bg-transparent';
/* A small one beside the tabs. */
const tabButton =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface';

/* An entry of a menu. */
const entry = (attributes: string, face: string) =>
  `<button ${attributes} role="menuitem" type="button" class="${row}">${face}</button>`;
/* One that the overview names, by the kind of the parts. */
const partEntry = (part: string, face: string) => entry(`data-viewer-part="${part}"`, `${face}<span></span>`);

/* The sheets of a workbook under the document, one shown at a time. While the
   pen is down the row also takes a new sheet, and the arrow opens the menu that
   moves or deletes the sheet shown, as a right click on a tab does. */
export function sheets() {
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
    ${named('Sheet options')}
    aria-haspopup="menu"
    aria-expanded="false"
    class="${tabButton}"
  >
    ${icon('chevron', 'h-3.5 w-3.5 rotate-180')}
  </button>
  <button
    data-viewer-sheet-new
    hidden
    type="button"
    ${named('New sheet')}
    class="${tabButton}"
  >
    ${icon('plus')}
  </button>
</div>
<div
  data-viewer-sheet-menu
  hidden
  role="menu"
  aria-label="Sheet options"
  class="${menu}"
>
  ${entry('data-viewer-sheet-move="-1"', `${icon('chevron', 'h-4 w-4 rotate-90')}Move sheet left`)}
  ${entry('data-viewer-sheet-move="1"', `${icon('chevron', 'h-4 w-4 -rotate-90')}Move sheet right`)}
  ${entry('data-viewer-sheet-delete', `${icon('sheetDelete')}Delete sheet`)}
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
        ${undoAndRedo(roundButton)}
      </span>
      ${roundButton('data-viewer-overview-close', 'Close', icon('close'))}
    </div>
    <ol
      data-viewer-overview-list
      class="relative grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 overflow-y-auto px-3 pb-4 in-data-beside:grid-cols-1 in-data-beside:px-2"
    >
    </ol>
  </aside>`;
}

export function overviewMenu() {
  return `
<div
  data-viewer-overview-menu
  hidden
  role="menu"
  class="${menu}"
>
  ${partEntry('turn', icon('pageRotate'))}
  ${partEntry('new', icon('pageAdd'))}
  ${partEntry('up', icon('chevron', 'h-4 w-4 rotate-180'))}
  ${partEntry('down', icon('chevron'))}
  ${partEntry('delete', icon('pageDelete'))}
</div>`;
}
