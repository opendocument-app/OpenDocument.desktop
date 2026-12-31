/*
  The views of a document in the engine: one of the whole, and one for each of
  its sheets, slides or pages.
*/
import type { Backend, OpenDocument } from '../core/backend';

/** `whole` is the view of the kind `document`, and the parts are the others. */
export async function viewsOf(engine: Backend, doc: OpenDocument) {
  const views = await doc.listViews();
  if (!views.length) throw new Error('The document has nothing to show.');
  const { document } = engine.enums().HtmlViewKind;
  const at = Math.max(0, views.findIndex((v) => v.kind === document));
  return { whole: views[at], parts: views.filter((_, i) => i !== at) };
}
