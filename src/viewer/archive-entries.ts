/*
  The entries of an open archive: one is read to open it as a document, or saved
  to a file.
*/
import type { Backend } from '../core/backend';
import { errorText } from '../errors';
import { extensionOf } from '../file-names';
import type { Say } from './alert';
import { detectType } from './open-document';
import type { Session, Source } from './session';

export interface ArchiveHost {
  files: Pick<typeof import('../platform'), 'pickSaveTarget' | 'writeFile'>;
  engine: Backend;
  session(): Session | null;
  say: Say;
}

/*
  An archive entry the listing carries inline, as a base64 `data:` url. The
  listing does so for an entry whose path has no place beside it, such as one
  that climbs out with `..`.
*/
function inlineEntry(url: string): Uint8Array {
  const match = /^data:[^,]*;base64,(.*)$/s.exec(url);
  if (!match) throw new Error('The entry is not readable.');
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; ++i) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function createArchiveEntries({ files, engine, session, say }: ArchiveHost) {
  /** An entry is read or saved. */
  let reading = false;

  return {
    /** Reads the entry at `path`, to open it, or with `save` to write it to a
        file. Null where there is nothing to open. An entry that the engine
        cannot show stays in the list, so the error panel does not take the way
        back. `label` is the name of an entry the listing carries inline. */
    async take(path: string, save: boolean, label: string): Promise<Source | null> {
      const mine = session();
      // One at a time: a double click is two clicks.
      if (!mine || reading) return null;
      const archive = mine.source();
      const inline = path.startsWith('data:');
      const name = inline ? label || 'download' : path.slice(path.lastIndexOf('/') + 1) || path;
      let bytes: Uint8Array;
      reading = true;
      try {
        try {
          bytes = inline ? inlineEntry(path) : (await mine.opened.doc.read(path)).bytes;
        } catch (e) {
          if (session() === mine) say(`${name} could not be read from ${archive.name}: ${errorText(e)}`);
          return null;
        }
        if (save) {
          const target = await files.pickSaveTarget(name, extensionOf(name));
          if (!target) return null;
          try {
            await files.writeFile(target, bytes);
          } catch (e) {
            say(`${name} could not be saved: ${errorText(e)}`);
          }
          return null;
        }
        const type = await detectType(engine, bytes, name);
        // The archive may have gone while the engine read.
        if (session() !== mine) return null;
        if (!type?.capabilities?.translateHtml) {
          say(`${name} cannot be shown here. The ↓ beside it saves it.`, 'warn');
          return null;
        }
      } finally {
        reading = false;
      }
      return { bytes, name, path: null };
    },
  };
}
