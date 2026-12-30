/*
  The changes of one document that no save carries yet, and where each is: in
  the page, handed over by it, or in the engine. A document that opens gets a
  new one of these, so nothing of the document before is left in it.

  An edit is typed in the page, which keeps a log. `collect` has the page hand
  its log over, puts it into the engine, and gives the bytes for a file. The
  marks of a pdf stay in the page, which gives all of them each time.
*/
import type { OpenDocument, Recalculation } from '../core/backend';
import { applyLog, isHalfDone, opsOf, type SheetOp } from './apply-log';
import type { DocumentFrame } from './document-frame';

export interface ChangesHost {
  page: Pick<DocumentFrame, 'ask' | 'closeCell' | 'takeChanges'>;
  /** The page can have a cell open, whose text is no reported edit yet. */
  editing(): boolean;
  /** The page counts its changes no more, so the save has to come through. */
  handedOver(): void;
}

export interface Logs {
  /** Every edit since the document opened, in order. */
  logs: string[];
  /** How many of them the engine has. */
  applied: number;
}

export interface Collected {
  bytes: Uint8Array;
  /** What the engine computed; null for a document without cells. */
  recalc: Recalculation | null;
  /** Says that a file has the bytes. */
  written(): void;
}

export type Changes = ReturnType<typeof createChanges>;

export function createChanges({ page, editing, handedOver }: ChangesHost) {
  /** The log of the page holds edits, as the page reports it. */
  let inPage = false;
  /** The logs that the page handed over, and the engine does not have yet. */
  const waiting: string[] = [];
  /** The logs that the engine has. */
  const applied: string[] = [];
  /** Edits left the page, and no file has them. */
  let unsaved = false;
  /** The document is a checkpoint, which its file does not have. */
  let restored = false;

  /** Marks and page changes of a pdf that no save carries. */
  let marked = false;
  /** A save carried marks, so taking one back is a change too. */
  let marksSaved = false;
  /** Grows with each change of the marks, to tell one made during a save. */
  let marksVersion = 0;

  /** The page has cells that it could not compute. */
  let stale = false;
  /** The page shows something else than the engine has. */
  let behind = false;
  /** The engine refused edits, and the user has not read so yet. */
  let refused = false;
  /** Why the engine has only half of a log. No save can go on from there. */
  let halfDone: unknown = null;

  const dirty = () => inPage || unsaved || marked || waiting.length > 0 || restored;

  async function takeFromPage() {
    // A cell that is still open does not count as an edit, but it goes along.
    if (!editing() && !inPage) return;
    const before = unsaved;
    unsaved ||= inPage;
    try {
      await page.takeChanges();
    } catch (e) {
      if (!waiting.length) unsaved = before;
      throw e;
    }
    if (dirty()) handedOver();
  }

  /* Puts the edits of the page into the engine, and gives those it took. After
     this the two agree, and the log of the page starts again. */
  async function applyTo(doc: OpenDocument) {
    if (halfDone) throw halfDone;
    await takeFromPage();
    const ops: SheetOp[] = [];
    while (waiting.length) {
      unsaved = true;
      const [log] = waiting;
      let kept: SheetOp[];
      try {
        kept = await applyLog(doc, log);
      } catch (e) {
        if (isHalfDone(e)) halfDone = e;
        throw e;
      }
      // Whole: a replay drops the same edits again, and gives the same ids.
      applied.push(log);
      waiting.shift();
      ops.push(...kept);
      if (kept.length < opsOf(log).length) {
        // What came after was made on a page that has the refused edits.
        waiting.length = 0;
        refused = behind = true;
      }
    }
    return ops;
  }

  /*
    Whether the engine changed cells that the page does not show anew: ones it
    could not compute, and ones on another sheet than the edit. The page
    computes only the sheet that is edited.
  */
  function changedElsewhere(ops: SheetOp[], recalc: Recalculation) {
    if (!Object.values(recalc).some((cells) => cells.length)) return false;
    const sheets = new Set<number>();
    for (const { sheet } of [...ops, ...recalc.changed]) if (sheet !== undefined) sheets.add(sheet);
    return stale || sheets.size > 1 || ops.some((o) => o.op.endsWith('Sheet'));
  }

  async function collectEdits(doc: OpenDocument, cells: boolean, password: string | null): Promise<Collected> {
    const ops = await applyTo(doc);
    const recalc = cells ? await doc.recalculate() : null;
    if (recalc && changedElsewhere(ops, recalc)) behind = true;
    const bytes = password === null ? await doc.save() : await doc.save(password);
    return {
      bytes,
      recalc,
      written() {
        unsaved = restored = false;
      },
    };
  }

  async function collectMarks(doc: OpenDocument): Promise<Collected> {
    const version = marksVersion;
    const marks = await page.ask('annotation.getAnnotations');
    if (!marks) throw new Error('The marks could not be read back.');
    return {
      bytes: await doc.annotate(marks),
      recalc: null,
      written() {
        unsaved = restored = false;
        marksSaved = true;
        marked = marksVersion !== version;
      },
    };
  }

  return {
    dirty,
    /** Edits that the page still has, as far as it reported them. */
    inPage: () => inPage,

    /** The page says whether its log holds edits. */
    reportEdits(some: boolean) {
      inPage = some;
    },
    /** The marks changed, and the page can take some back. */
    reportMarks(some: boolean) {
      marksVersion++;
      marked = marksSaved || some;
    },
    /** The page could not compute some cells. */
    reportStale() {
      stale = true;
    },
    /** Takes a log that the page does not have any more. */
    take(log: string) {
      if (opsOf(log).length) waiting.push(log);
    },
    /** The document came from a checkpoint. */
    markRestored() {
      restored = true;
    },
    /** A new page shows what the engine has. */
    rendered() {
      inPage = stale = behind = false;
    },

    collectEdits,
    collectMarks,

    /** The edits so far. Their ids are those of the document as it opened, and
        not as a save wrote it, so that is what they apply to. */
    async logs(): Promise<Logs> {
      for (;;) {
        const count = applied.length + waiting.length;
        const log: string | null = editing() || inPage ? await page.ask('editing.getOperations') : null;
        // A save can take the log over meanwhile. It would be in here twice.
        if (count !== applied.length + waiting.length) continue;
        return { logs: [...applied, ...waiting, ...(log ? [log] : [])], applied: applied.length };
      }
    },
    /** Whether the page has edits that it did not hand over. It takes what a
        cell holds only as the cell closes, so that comes first. True without an
        answer. */
    async pageHasEdits() {
      page.closeCell();
      const log: string | null = await page.ask('editing.getOperations').catch(() => null);
      return log === null || opsOf(log).length > 0;
    },

    /** The page has to be rendered again to show what the engine has. */
    isBehind: () => behind,
    /** The engine refused edits, and `tellRefused` was not called since. */
    hasRefused: () => refused,
    tellRefused() {
      refused = false;
    },
  };
}
