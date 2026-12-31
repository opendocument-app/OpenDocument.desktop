/*
  How a document goes: it closes, after a question where it has changes, or it
  moves to another window with them. It takes no input from then on, so nothing
  that is typed gets lost.
*/
import type { Say } from './alert';
import type { DocumentFrame } from './document-frame';
import type { Rights } from './open-document';
import { sameOrigin, type Session } from './session';

/** A document on its way to another window: a checkpoint, a file, or a blank one. */
export interface Moved {
  name: string;
  kept?: string;
  path?: string;
  position?: unknown;
}

export interface LeavingHost {
  files: Pick<typeof import('../platform'), 'askToSave' | 'fileOrigin'>;
  frame: DocumentFrame;
  session(): Session | null;
  page(): { editing: boolean; rights: Rights };
  /** A document opens. */
  isOpening(): boolean;
  /** The question comes now. */
  asks(): void;
  say: Say;
  save(): Promise<boolean>;
  /** Runs a job between two saves. */
  alone<T>(job: () => Promise<T>): Promise<T>;
  /** Makes a checkpoint of the changes, and gives its id. */
  keepForMove(): Promise<string>;
}

export function createLeaving(root: HTMLElement, host: LeavingHost) {
  const { files, frame, say } = host;
  /** It is on its way to another window. */
  let moving = false;
  /** The user let the changes go, and the document is about to close. */
  let discarded = false;

  /** A cell can be open, with a change that the page did not report yet. */
  const takesEdits = () => host.page().editing && host.page().rights.edit;

  /** True if the document may go: it has no changes, or a question saved them
      or let them go. It takes no input from then on, until `stay`. */
  async function mayGo(): Promise<boolean> {
    if (moving) return false;
    const mine = host.session();
    if (!mine) return true;
    // What was typed while a save ran is asked about again.
    while (mine.changes.dirty() || !(await hold(mine))) {
      if (host.session() !== mine) return false;
      host.asks();
      const { rights } = host.page();
      const answer = await files.askToSave(mine.source().name, rights.edit || rights.mark);
      if (answer === 'cancel' || moving || host.session() !== mine) return false;
      if (answer === 'discard') {
        discarded = root.inert = true;
        return true;
      }
      if (!(await host.save())) return false;
    }
    return host.session() === mine;
  }

  /* Stops the input of a document that is about to go. False where it has
     changes, also in a cell that is still open, and it goes on. */
  async function hold({ changes }: Session) {
    const focused = frame.hasFocus();
    root.inert = true;
    let clean = true;
    if (takesEdits()) {
      clean = !(await changes.pageHasEdits());
    } else if (host.page().editing) {
      // Its answer comes after what the page had to say before.
      await frame.ask('getPosition').catch(() => null);
    }
    if (clean && !changes.dirty()) return true;
    stay();
    if (focused) frame.focus();
    return false;
  }

  /** It does not go after all. */
  function stay() {
    if (moving) return;
    discarded = root.inert = false;
  }

  /** What another window needs to go on with the document: a checkpoint where
      it has changes, else its file and the place. Null where it has to stay. */
  async function handOver(): Promise<Moved | null> {
    const mine = host.session();
    if (host.isOpening() || moving || !mine) return null;
    const focused = frame.hasFocus();
    moving = root.inert = true;
    try {
      return await host.alone(() => pack(mine));
    } catch (e: any) {
      moving = root.inert = false;
      if (focused) frame.focus();
      say(`${mine.source().name} could not move to another window. ${e?.message ?? e}`);
      return null;
    }
  }

  async function pack(mine: Session): Promise<Moved> {
    const { name, path, bytes, origin } = mine.source();
    const position = await mine.position();
    const open = takesEdits() && (await mine.changes.pageHasEdits());
    if (mine.changes.dirty() || open) return { name, kept: await host.keepForMove() };
    // The other window reads the file, so it has to be the one shown here.
    const now = path && (await files.fileOrigin(path).catch(() => null));
    if (path && now && (!origin || sameOrigin(origin, now))) return { name, path, position };
    if (!path && !bytes) return { name };
    if (path) throw new Error('Its file is gone or has changed. Save a copy first.');
    throw new Error('It has no file of its own.');
  }

  return { mayGo, stay, handOver, isMoving: () => moving, isDiscarded: () => discarded };
}
