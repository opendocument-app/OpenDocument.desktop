/*
  What the page of a document offers for its edits. The page says it once it is
  ready, and the viewer shows the tools for that.
*/

import type { EditGesture, FormatKey } from './page';

export interface EditOffers {
  /** The calls of `odr.editing` that the page takes. None where the document
      cannot be edited. */
  calls: EditGesture[];
  /** The keys that `odr.editing.format` takes. */
  formats: FormatKey[];
  /** The document has cells: a sheet of a workbook, or a csv. */
  isSheet: boolean;
  /** The layouts a new slide starts from; a presentation has some. */
  slideLayouts: string[];
  /** The index of the one a new slide usually has. */
  usualLayout: number;
  /** A drawing takes a picture without a caret. */
  isDrawing: boolean;
  /** A pdf takes marks. */
  marks: boolean;
}

export const NO_OFFERS: EditOffers = {
  calls: [],
  formats: [],
  isSheet: false,
  slideLayouts: [],
  usualLayout: 0,
  isDrawing: false,
  marks: false,
};

/** What to do with the page in the edit mode. */
export function editHint({ calls, formats, isSheet, slideLayouts, marks }: EditOffers) {
  const styles = calls.includes('format');
  if (marks) {
    return 'Select text, then a tool, to mark it once. A pressed tool marks every selection; Draw draws on the page, and a tap places your signature.';
  }
  if (isSheet) {
    return styles
      ? 'Type a value or a formula such as =SUM(B2:B4) into a cell. Drag over cells, or click a header, to format them or to add and remove rows and columns.'
      : 'Type into a cell; Enter keeps the value, Escape drops it. Click a header to add and remove rows and columns. A csv has no styles.';
  }
  if (slideLayouts.length) {
    return 'Click into an outlined text box to type. The slide buttons act on the slide the caret is in, or else the one at the top.';
  }
  if (calls.includes('insertTextBox')) return 'Click into an outlined text box to type, or add one to the page.';
  if (!styles) return 'Type into the file. It is plain text, so it saves as UTF-8 with no styles.';
  return formats.includes('underline')
    ? 'Type into the document. Select some text for the buttons, or use the keyboard shortcuts for bold, italic and underline. "- " or "1. " starts a list.'
    : 'Type into the document. Select some text for the buttons, or use the keyboard shortcuts for bold and italic. "- " or "1. " starts a list. A block this editor cannot write back whole stays as it is.';
}
