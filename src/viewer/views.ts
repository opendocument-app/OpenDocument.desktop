/*
  The views of a document in the engine: one of the whole, and one for each of
  its sheets, slides or pages.
*/
import type { OpenDocument } from '../core/backend';

/** `whole` is the view called "document", or the only one of a file that has
    none. It comes first, so a sheet of that name is a part. */
export async function viewsOf(doc: OpenDocument) {
  const views = await doc.listViews();
  if (!views.length) throw new Error('The document has nothing to show.');
  const at = Math.max(0, views.findIndex((v) => v.name === 'document'));
  return { whole: views[at], parts: views.filter((_, i) => i !== at) };
}
