import type { OpenDocument } from '../core/backend';

export type SheetOp = { op: string; sheet?: number };

export const opsOf = (log: string): SheetOp[] => JSON.parse(log).ops;

/** Puts the operations of `log` into `doc`, and gives those that it took. */
export async function applyLog(doc: OpenDocument, log: string): Promise<SheetOp[]> {
  const refused = await doc.editFitting(log);
  if (refused.length) console.warn('The engine refused edits:', refused);
  const left = new Set(refused.map(({ index }) => index));
  return opsOf(log).filter((_, i) => !left.has(i));
}
