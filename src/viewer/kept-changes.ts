/*
  The checkpoints of the open document: its unsaved changes, kept in the data
  directory of the app until a save has them or the user lets them go. The
  user's file is written by a save alone. `autosave.ts` says when one is made,
  and `checkpoint.ts` makes its bytes.
*/
import type { Backend } from '../core/backend';
import type { Checkpoint } from '../platform';
import type { Say } from './alert';
import { createAutosave } from './autosave';
import { makeCheckpoint } from './checkpoint';
import { sameStamp, type Snapshot, type Source } from './session';

export interface KeptChangesHost {
  files: Pick<
    typeof import('../platform'),
    | 'checkpointBytes'
    | 'checkpoints'
    | 'discardCheckpoint'
    | 'dropCheckpoint'
    | 'fileStamp'
    | 'freeCheckpoint'
    | 'holdCheckpoint'
    | 'keepCheckpoint'
  >;
  /** The engine that makes them. */
  keeper: Backend;
  isDirty(): boolean;
  /** A stroke or a composition runs. */
  isBusy(): Promise<boolean>;
  /** The document as it is now, or null where it is in flux. */
  snapshot(): Promise<Snapshot | null>;
  say: Say;
  saveCopy(): void;
}

/* When a checkpoint was made, for the user to read. */
function timeOf(time: number) {
  const day = new Date(time);
  const today = day.toDateString() === new Date().toDateString();
  return day.toLocaleString(undefined, { timeStyle: 'short', ...(today ? {} : { dateStyle: 'medium' }) });
}

/** Says that there is one. */
export const keptMessage = ({ time }: Checkpoint) => `Unsaved changes from ${timeOf(time)} were kept.`;

export function createKeptChanges({ files, keeper, isDirty, isBusy, snapshot, say, saveCopy }: KeptChangesHost) {
  /** The checkpoint that this document is, from the start of its restore. */
  let id: string | null = null;
  /** It is on its way to the screen. */
  let restoring = false;
  /** The last one asked to go. A window that closes waits for it. */
  let dropping: Promise<unknown> = Promise.resolve();
  /** Takes back that changes are not kept. */
  let takeBack = () => {};

  /* False where the engine refused some of the changes. */
  async function keep(as: string, { content, about }: Snapshot, time: number) {
    const { bytes, whole } = await makeCheckpoint(keeper, content);
    await files.keepCheckpoint({ ...about, id: as, time }, bytes);
    return whole;
  }

  const autosave = createAutosave({
    busy: isBusy,
    read: snapshot,
    keep,
    drop(old) {
      dropping = files.dropCheckpoint(old).catch((e) => console.warn(e));
    },
    hold(mine) {
      void files.holdCheckpoint(mine);
      return () => void files.freeCheckpoint(mine);
    },
    failed(since) {
      takeBack = say(`Changes since ${timeOf(since)} could not be kept. Save a copy now.`, 'error', [
        ['Save a copy', saveCopy],
      ]);
    },
    works: () => takeBack(),
  });

  return {
    /** The checkpoint that the document is, or is about to be. */
    id: () => id,
    /** The document on its way to the screen is a checkpoint. */
    isRestoring: () => restoring,

    /** A document opens. It is the checkpoint `kept`, which `load` holds. */
    opens(kept?: Checkpoint) {
      autosave.opened();
      if (!kept) return;
      id = kept.id;
      restoring = true;
      autosave.adopt(kept.id, () => void files.freeCheckpoint(kept.id));
    },
    /** The document is on the screen. */
    shown() {
      restoring = false;
    },
    /** The document changed, or a save has its changes. */
    update() {
      if (isDirty()) autosave.changed();
      else autosave.forget();
    },
    /** The file has the changes, so the checkpoint goes. What was typed while
        the file was written starts the next one. */
    saved() {
      autosave.forget();
      if (isDirty()) autosave.changed();
    },
    /** Keeps the changes now: the document goes to the back. */
    now: autosave.now,

    /** Holds a checkpoint and reads it. Null where another window has it, or
        where `signal` is aborted meanwhile. */
    async load(kept: Checkpoint, signal: AbortSignal): Promise<{ source: Source; changed: boolean } | null> {
      id = kept.id;
      // Another window can have it, since the list was painted.
      if (!(await files.holdCheckpoint(kept.id))) {
        id = null;
        return null;
      }
      let bytes: Uint8Array;
      try {
        bytes = await files.checkpointBytes(kept.id);
      } catch (e) {
        id = null;
        void files.freeCheckpoint(kept.id);
        throw e;
      }
      const now = kept.path ? await files.fileStamp(kept.path) : null;
      if (signal.aborted) {
        void files.freeCheckpoint(kept.id);
        return null;
      }
      const changed = now !== null && !sameStamp(kept.origin, now);
      // With another original or none, a save asks for a place.
      const path = changed || !now ? null : kept.path;
      return { source: { bytes, name: kept.name, path, stamp: kept.origin }, changed };
    },

    /** Offers the checkpoint of the file that just opened, if it has one. */
    async offer(path: string, stays: () => boolean, restore: (kept: Checkpoint) => void) {
      const kept = (await files.checkpoints().catch(() => [])).find((c) => c.path === path);
      if (!kept || !stays() || isDirty()) return;
      say(keptMessage(kept), 'warn', [
        ['Restore', () => restore(kept)],
        [
          'Discard',
          () => {
            void files.discardCheckpoint(kept.id);
            say(null);
          },
        ],
      ]);
    },

    /** Keeps the changes for another window, and gives the id. */
    async keepForMove(): Promise<string> {
      const moved = `moved${Date.now()}`;
      const log = (s: Snapshot | null) => s && JSON.stringify([s.content.logs, s.content.marks]);
      try {
        let shot = await snapshot();
        // What was under way as the input stopped can still arrive.
        for (let i = 0; shot && i < 5; ++i) {
          if (!(await keep(moved, shot, Date.now()))) throw new Error('Some of its changes cannot be kept. Save it first.');
          const now = await snapshot();
          if (log(now) === log(shot)) return moved;
          shot = now;
        }
        throw new Error('Try again in a moment.');
      } catch (e) {
        await files.discardCheckpoint(moved).catch(() => {});
        throw e;
      }
    },

    /** The document closes, and its checkpoint goes. One that did not get to
        the screen is still there to restore. */
    close() {
      if (restoring) autosave.leave();
      else autosave.forget();
      restoring = false;
      id = null;
      keeper.stop();
    },
    /** The window closes. The checkpoint stays where it has something that was
        neither saved nor `discarded`. */
    async closeWindow(discarded: boolean) {
      if (restoring || (isDirty() && !discarded)) autosave.leave();
      else autosave.forget();
      await dropping;
    },
  };
}
