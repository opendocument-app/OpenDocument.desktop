/*
  The markup of a document for the print window, which shows it as a top-level
  page. Tauri prints a top-level page on all three systems, but on macOS not a
  frame inside one.
*/
import type { Backend } from '../core/backend';
import { SHEET_CAPS } from './open-document';

export interface PrintRequest {
  name: string;
  password: string | null;
  /** Of a workbook, only this sheet. */
  sheet?: string;
}

/** Renders the document once more, with every part laid out and with light
    colours. Takes the bytes. */
export async function printMarkup(engine: Backend, bytes: Uint8Array, { name, password, sheet }: PrintRequest) {
  const doc = await engine.open(bytes, {
    lazyLayout: false,
    editable: false,
    textDocumentMargin: true,
    ...SHEET_CAPS,
    colorScheme: engine.enums().HtmlColorScheme.light,
    name,
  });
  try {
    if (password !== null && (await doc.isPasswordEncrypted())) await doc.decrypt(password);
    const views = await doc.listViews();
    // The view of the whole document is called that.
    const whole = views.find((v) => v.name === 'document') ?? views[0];
    const view = views.find((v) => v.name === sheet && v.name !== 'document') ?? whole;
    return withoutScripts((await doc.render(view.index)).html);
  } finally {
    void doc.close().catch(() => {});
  }
}

/* The print window needs no script: this render lays out everything, and the
   scripts are the editor. */
function withoutScripts(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script')) s.remove();
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
