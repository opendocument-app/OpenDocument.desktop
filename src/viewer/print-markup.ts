/*
  The markup of a document for the print window, which shows it as a top-level
  page. Tauri prints a top-level page on all three systems, but on macOS not a
  frame inside one.
*/
import type { Backend, OpenDocument } from '../core/backend';
import { SHEET_CAPS } from './open-document';
import { viewsOf } from './views';

/** Renders `doc` with every part laid out and with light colours, of a workbook
    only the sheet named `sheet`. It leaves `doc` with these options. */
export async function printMarkup(engine: Backend, doc: OpenDocument, sheet?: string) {
  await doc.configure({
    lazyLayout: false,
    editable: false,
    textDocumentMargin: true,
    ...SHEET_CAPS,
    colorScheme: engine.enums().HtmlColorScheme.light,
  });
  const { whole, parts } = await viewsOf(engine, doc);
  const view = parts.find((v) => v.name === sheet) ?? whole;
  return withoutScripts((await doc.render(view.index)).html);
}

/* The print window needs no script: this render lays out everything, and the
   scripts are the editor. */
function withoutScripts(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script')) s.remove();
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
