import type { OpenDocument } from '../core/backend';
import { errorName } from '../errors';

export type SheetOp = { op: string; sheet?: number };

/* The operations that the engine cannot take back. A log that is refused after
   one of them would leave the document half changed. */
const LASTING_OPS = ['deleteRows', 'deleteColumns', 'setListStart'];

export const opsOf = (log: string): SheetOp[] => JSON.parse(log).ops;

/** Whether the engine could not take back a log that it refused, so that it has
    some of it. The core has no type for that error. */
export const isHalfDone = (e: unknown) => e instanceof Error && /could not be taken back/.test(e.message);

/*
  Puts the operations of `log` into `doc`, and gives those that it took. The
  engine takes a log whole or not at all, so after a refusal they go in one by
  one. A refused operation that only sets a property or a cell is left out
  alone. After any other, the rest could land in the wrong place, so it is
  left out too.
*/
export async function applyLog(doc: OpenDocument, log: string): Promise<SheetOp[]> {
  const ops = opsOf(log);
  if (!ops.some((o) => LASTING_OPS.includes(o.op))) {
    try {
      await doc.edit(log);
      return ops;
    } catch (e) {
      // An engine that crashed, or that could not take the log back, or the one
      // operation of a plain text.
      if (errorName(e) === 'RuntimeError' || isHalfDone(e)) throw e;
      if (ops.some((o) => o.op === 'setContent')) throw e;
      console.warn(e);
    }
  }
  const kept: SheetOp[] = [];
  for (const op of ops) {
    try {
      await doc.edit(JSON.stringify({ version: 3, ops: [op] }));
      kept.push(op);
    } catch (e) {
      if (errorName(e) === 'RuntimeError') throw e;
      console.warn(e);
      if (!op.op.startsWith('set') || op.op === 'setText') break;
    }
  }
  return kept;
}
