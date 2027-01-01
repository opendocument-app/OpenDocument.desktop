/*
  The two notes under the bar about the cells of a sheet: that the app does not
  show all of them, and that it could not compute some.
*/
import type { Recalculation, View } from '../core/backend';
import { controlsOf } from './controls';

export function createCellNotes(root: HTMLElement) {
  const { find } = controlsOf(root);
  const cutNote = find('cut');
  const staleNote = find('stale');

  /** The cells that wait for a save, by the name of their sheet. */
  const stale = new Map<string, number>();
  /** The sheets of the workbook; null before an edit could change them. */
  let sheets: string[] | null = null;

  function paintStale() {
    let count = 0;
    for (const [name, cells] of stale) if (!sheets || sheets.includes(name)) count += cells;
    staleNote.hidden = count === 0;
    if (!count) return;
    staleNote.textContent = `${count} formula ${count === 1 ? 'cell shows a result' : 'cells show results'} that the app could not compute after your edit. A save computes ${count === 1 ? 'it' : 'them'} again.`;
  }

  return {
    /** What the markup leaves out of the sheet, if it does. */
    showCut(cut: View['sheetCut']) {
      const n = (value: number) => value.toLocaleString();
      const parts: string[] = [];
      if (cut && cut.renderedRows < cut.contentRows) {
        parts.push(`the first ${n(cut.renderedRows)} of ${n(cut.contentRows)} rows`);
      }
      if (cut && cut.renderedColumns < cut.contentColumns) {
        parts.push(`the first ${n(cut.renderedColumns)} of ${n(cut.contentColumns)} columns`);
      }
      cutNote.hidden = parts.length === 0;
      if (cutNote.hidden) return;
      cutNote.textContent = `This sheet is too large to show completely. The app shows ${parts.join(' and ')}. The rest stays in the file.`;
    },
    /** How many cells of a sheet wait for a save to compute them. */
    showStale(sheet: string, count: number) {
      stale.set(sheet, count);
      paintStale();
    },
    /** The workbook has these sheets now. An undo can bring one back, and the
        page does not tell its cells again, so those of a deleted one stay known. */
    showSheets(names: string[]) {
      sheets = names;
      if (stale.size) paintStale();
    },
    clearStale() {
      sheets = null;
      stale.clear();
      paintStale();
    },
    /** What a save could not compute either. Without any, the note stays as it is. */
    showUncomputed(recalc: Recalculation | null) {
      const count = (recalc?.unevaluated?.length ?? 0) + (recalc?.circular?.length ?? 0);
      if (!count) return;
      staleNote.textContent = `${count} formula ${count === 1 ? 'cell' : 'cells'} could not be computed here. A spreadsheet app computes ${count === 1 ? 'it' : 'them'} when it opens the saved file.`;
      staleNote.hidden = false;
    },
  };
}
