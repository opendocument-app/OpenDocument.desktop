/*
  Writes the open document to its file. A file that another program changed is
  not overwritten: the document lets go of it, and a save asks for a place.
*/
import type { Recalculation } from '../core/backend';
import type { Say } from './alert';
import type { Collected } from './changes';
import { extensionOf } from './open-document';
import { sameOrigin, type Session } from './session';

export interface SavingHost {
  files: Pick<typeof import('../platform'), 'baseName' | 'fileOrigin' | 'pickSaveTarget' | 'writeFile'>;
  session(): Session | null;
  /** The document takes changes, so there can be something to save. */
  canSave(): boolean;
  collect(from: Session): Promise<Collected>;
  /** Another document has that file open. */
  isOpenElsewhere(path: string): Promise<boolean>;
  say: Say;
  /** A write starts. */
  begin(): Promise<void>;
  /** The file has the changes, and the document its name. */
  written(from: Session, path: string): void;
  /** The document let go of its file. */
  left(from: Session): void;
  /** The page has to show what the file has. */
  showSaved(recalc: Recalculation | null): Promise<void>;
  /** A write is over, whether it worked or not. */
  end(): void;
}

export function createSaving(host: SavingHost) {
  const { files, say } = host;
  const isCurrent = (mine: Session) => host.session() === mine;

  /* One save or print after the other: each starts with what the engine has. */
  let last: Promise<unknown> = Promise.resolve();
  function alone<T>(job: () => Promise<T>): Promise<T> {
    const next = last.then(job);
    last = next.catch(() => {});
    return next;
  }

  /*
    Saves to the file of the document, or to a new one for "Save As" and for a
    document that was never saved. The file keeps the format it was opened as,
    so "Save As" offers only that extension. True where the file has it all.
  */
  async function save(as = false): Promise<boolean> {
    const mine = host.session();
    if (!mine || !host.canSave()) return false;
    say(null);
    let picked: string | null = null;
    const { name, path } = mine.source();
    if (as || !path) {
      picked = await files.pickSaveTarget(path ?? name, extensionOf(name));
      if (!picked || !isCurrent(mine)) return false;
      if (await host.isOpenElsewhere(picked)) {
        say(`${files.baseName(picked)} is open too. Close it first, or pick another name.`);
        return false;
      }
    }
    return alone(async () => {
      // The save before this one can have changed the path.
      const target = picked ?? mine.source().path;
      if (!isCurrent(mine) || !target) return false;
      if (!picked && (await isChanged(mine, target))) {
        if (isCurrent(mine)) leaveFile(mine);
        return false;
      }
      return isCurrent(mine) && write(mine, target);
    });
  }

  async function write(mine: Session, target: string): Promise<boolean> {
    await host.begin();
    try {
      const { bytes, recalc, written } = await host.collect(mine);
      await files.writeFile(target, bytes);
      if (!isCurrent(mine)) return false;
      mine.savedAs(bytes, files.baseName(target), target);
      written();
      host.written(mine, target);
      const now = await files.fileOrigin(target);
      if (!isCurrent(mine)) return false;
      mine.setOrigin(now);
      await host.showSaved(recalc);
      return true;
    } catch (e: any) {
      if (!isCurrent(mine)) return false;
      const detail = e?.message || e?.name || String(e) || 'Unknown error.';
      say(`${mine.source().name} could not be saved: ${detail} Your changes are still here.`);
      return false;
    } finally {
      host.end();
    }
  }

  /* Whether the file is another one than was opened or last saved. */
  async function isChanged(mine: Session, path: string) {
    const now = await files.fileOrigin(path);
    const known = mine.source().origin ?? null;
    return now !== null && known !== null && !sameOrigin(known, now);
  }

  /** The file belongs to another program now, so a save asks for a place. */
  function leaveFile(mine: Session) {
    mine.leaveFile();
    host.left(mine);
    sayChanged(mine);
  }

  function sayChanged(mine: Session) {
    say(`${mine.source().name} has changed since then. Save a copy to keep both.`, 'warn', [
      ['Save a copy', () => void save(true)],
    ]);
  }

  return { save, alone, leaveFile, sayChanged };
}
