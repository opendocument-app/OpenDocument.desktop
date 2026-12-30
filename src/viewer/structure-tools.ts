/*
  The rows and columns of a sheet or a table, and the slides of a presentation.
*/
import { controlsOf, keepFocus } from './controls';
import type { DocumentFrame } from './document-frame';
import { NO_OFFERS, type EditOffers } from './edit-offers';

type CellEdit = 'insertRows' | 'deleteRows' | 'insertColumns' | 'deleteColumns' | 'removeTable';
type SlideEdit = 'insertSlide' | 'removeSlide' | 'moveSlide' | 'insertTextBox';

/* The row and column edits of a sheet, as the table of a text takes them at
   the caret's cell. */
const TABLE_EDITS = {
  insertRows: 'insertTableRow',
  deleteRows: 'removeTableRow',
  insertColumns: 'insertTableColumn',
  deleteColumns: 'removeTableColumn',
  removeTable: 'removeTable',
} as const;

export function createStructureTools(root: HTMLElement, { call, ask, inTurn }: DocumentFrame) {
  const { find, all } = controlsOf(root);
  const cellGroup = find('structure');
  const cellBtns = all<HTMLButtonElement>('structure-call');
  const slideGroup = find('slides');
  const slideOnly = all('slide-only');
  const slideBtns = all<HTMLButtonElement>('slide-call');
  const layoutSelect = find<HTMLSelectElement>('layout');

  let offers = NO_OFFERS;
  /** The caret is in a table of a text. */
  let inTable = false;

  /* In a text, the rows and columns are those of the table the caret is in. */
  function paintCells() {
    const { calls, isSheet } = offers;
    cellGroup.hidden = !(isSheet ? calls.includes('insertRows') : inTable && calls.length > 0);
  }

  /* The layouts of the open presentation, in the order `insertSlide` counts
     them. The one picked stays picked while the document is open; a new one
     starts on Title and Content, where it has one. */
  function paintLayouts(names: string[]) {
    const picked = layoutSelect.value;
    layoutSelect.replaceChildren(...names.map((name, i) => new Option(name, String(i))));
    const fallback = Math.max(0, names.indexOf('Title and Content'));
    layoutSelect.value = picked && Number(picked) < names.length ? picked : String(fallback);
  }

  function editCells(edit: CellEdit, where: string | undefined) {
    if (!offers.isSheet || edit === 'removeTable') {
      call(`editing.${TABLE_EDITS[edit]}`, { after: where === 'below' || where === 'right' });
    } else if (edit === 'insertRows') {
      call('editing.insertRows', where as 'above' | 'below');
    } else if (edit === 'insertColumns') {
      call('editing.insertColumns', where as 'left' | 'right');
    } else {
      call(`editing.${edit}`);
    }
  }

  /** The layout picked for a new slide. */
  const slideLayout = () => Number(layoutSelect.value) || 0;

  /* The page takes the slide the caret is in, or else the one shown. */
  async function moveSlide(by: number) {
    const [at, count] = await Promise.all([ask('editing.currentSlide'), ask('getPageCount')]);
    // Past either end is no move, and no refusal either.
    if (at !== null && at + by >= 0 && at + by < count) call('editing.moveSlide', { by });
  }

  keepFocus(...cellBtns, ...slideBtns);
  for (const b of cellBtns) {
    b.addEventListener('click', () => editCells(b.dataset.viewerStructureCall as CellEdit, b.dataset.viewerStructureWhere));
  }
  for (const b of slideBtns) {
    b.addEventListener('click', () => {
      const edit = b.dataset.viewerSlideCall as SlideEdit;
      if (edit === 'moveSlide') inTurn(() => moveSlide(Number(b.dataset.viewerSlideStep) || 0));
      else if (edit === 'insertSlide') call('editing.insertSlide', { layout: slideLayout() });
      else call(`editing.${edit}`, {});
    });
  }

  return {
    offer(next: EditOffers) {
      offers = next;
      const { calls, isSheet, slideLayouts } = offers;
      for (const b of cellBtns) if (b.dataset.viewerStructureCall === 'removeTable') b.hidden = isSheet;
      paintCells();
      slideGroup.hidden = !(slideLayouts.length > 0 || calls.includes('insertTextBox'));
      for (const el of slideOnly) el.hidden = slideLayouts.length === 0;
      paintLayouts(slideLayouts);
    },
    showInTable(inside: boolean) {
      inTable = inside;
      paintCells();
    },
    slideLayout,
  };
}
