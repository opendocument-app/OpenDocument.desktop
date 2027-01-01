/*
  One open document, from the time it is open until it closes: the document in
  the engine, the file it belongs to, and its unsaved changes. The viewer makes
  one for each document it opens, and nothing of it is left for the next.
*/
import type { Backend, OpenDocument, OpenOptions, View } from '../core/backend';
import type { FileStamp } from '../platform';
import { applyLog } from './apply-log';
import { createChanges, type ChangesHost } from './changes';
import type { CheckpointSource } from './checkpoint';
import type { DocumentFrame } from './document-frame';
import type { OpenedDocument } from './open-document';
import { printMarkup } from './print-markup';
import { viewsOf } from './views';

/** A file to open. A new document has no bytes, and one that was never saved
    has no path. */
export interface Source {
  bytes: Uint8Array | null;
  name: string;
  path: string | null;
  /** The file at `path` as the bytes were read or written. A checkpoint has
      the one of its original. */
  stamp?: FileStamp | null;
  /** In an archive the open document came from: the path of that entry. */
  entry?: string;
}

export const sameStamp = (a: FileStamp | null, b: FileStamp | null) => a?.size === b?.size && a?.modified === b?.modified;

/** The markup of a document, and the sheets it has. */
export interface Rendered {
  html: string;
  sheets: string[];
  /** What the markup leaves out of a sheet, by its name. A csv has no names, so
      its own is under ''. */
  cuts: Map<string, View['sheetCut']>;
}

export type Session = ReturnType<typeof createSession>;
/** What a checkpoint is made from, and what is kept beside it. */
export type Snapshot = NonNullable<Awaited<ReturnType<Session['snapshot']>>>;

export function createSession(
  opened: OpenedDocument,
  first: Source,
  frame: DocumentFrame,
  host: Omit<ChangesHost, 'page'>,
) {
  const { doc, base, blank, options, password } = opened;
  const changes = createChanges({ ...host, page: frame });
  let source = first;
  let closed = false;

  const position = () => frame.ask('getPosition').catch(() => null);

  return {
    opened,
    changes,
    /** Where the reader is in the page. */
    position,

    /** The file it belongs to. A save replaces it. */
    source: () => source,
    /** The file has the document with these bytes now. */
    savedAs(bytes: Uint8Array, name: string, path: string) {
      source = { bytes, name, path };
    },
    /** The file as the save left it. */
    setStamp(stamp: FileStamp | null) {
      source.stamp = stamp;
    },
    /** The file belongs to another program now, so a save asks for a place. */
    leaveFile() {
      source = { ...source, path: null };
    },

    /** The whole of it. In a workbook, the parts name the tabs. */
    async render(engine: Backend): Promise<Rendered> {
      const { whole, parts } = await viewsOf(engine, doc);
      const { html } = await doc.render(whole.index);
      return {
        html,
        sheets: opened.partKind === 'sheet' ? parts.map((v) => v.name) : [],
        cuts: new Map([['', whole.sheetCut], ...parts.map((v) => [v.name, v.sheetCut] as const)]),
      };
    },

    /** The bytes for a file, with every change of the page. */
    collect: (marks: boolean, cells: boolean) =>
      marks ? changes.collectMarks(doc) : changes.collectEdits(doc, cells, password),

    /** The markup for a print, with every change of the page. */
    async print(engine: Backend, marks: boolean, cells: boolean, sheet?: string): Promise<string> {
      if (!marks) {
        if (changes.dirty()) await changes.applyEdits(doc, cells);
        try {
          return await printMarkup(engine, doc, sheet);
        } finally {
          await doc.configure(options);
        }
      }
      // The marks are in the page or in the file, and never in the engine.
      const { bytes, name } = source;
      const marked = changes.dirty() || !bytes ? (await changes.collectMarks(doc)).bytes : bytes.slice();
      const copy = await engine.open(marked, { name });
      try {
        return await printMarkup(engine, copy);
      } finally {
        copy.close();
      }
    },

    /** The document as it is now, for a checkpoint. Null where it is in flux. */
    async snapshot(marked: boolean) {
      const { logs, applied } = marked ? { logs: [], applied: 0 } : await changes.logs();
      const marks = marked ? await frame.ask('annotation.getAnnotations') : null;
      const at = await position();
      if (closed || (marked && !marks)) return null;
      const { name, path, stamp = null } = source;
      const content: CheckpointSource = { name, base, blank, logs, applied, marks, password };
      return { content, about: { name, kind: opened.mimeType, path, origin: stamp, position: at } };
    },

    /** The file in a second decode, with the changes so far where `edited`. */
    async decode(engine: Backend, over: OpenOptions, edited: boolean): Promise<OpenDocument> {
      const { logs } = edited ? await changes.logs() : { logs: [] };
      const { hostOrigin, pageLayout, textScale, ...shown } = options;
      const config = { ...shown, ...over };
      const copy = base ? await engine.open(base.slice(), config) : await engine.create(blank!, config);
      try {
        if (await copy.isPasswordEncrypted()) await copy.decrypt(password ?? '');
        for (const log of logs) await applyLog(copy, log);
        return copy;
      } catch (e) {
        copy.close();
        throw e;
      }
    },

    close() {
      closed = true;
      doc.close();
    },
  };
}
