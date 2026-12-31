/*
  A checkpoint: the document with its unsaved changes, as a file of its own.
  The changes go into a second decode of the document, in an engine of its own,
  so a failure there takes nothing from the open document.
*/
import type { Backend, OpenDocument } from '../core/backend';
import { applyLog, opsOf } from './apply-log';
import type { Logs } from './changes';

export interface CheckpointSource extends Logs {
  name: string;
  /** The document as it was opened, or null for one made from `blank`. */
  base: Uint8Array | null;
  /** The type of a new document. */
  blank: number | undefined;
  /** The marks of a pdf, which has no logs. */
  marks: string | null;
  password: string | null;
}

/** `whole` is false where the engine refused changes that the user does not
    know of. */
export async function makeCheckpoint(engine: Backend, from: CheckpointSource) {
  try {
    await engine.load();
    const doc = from.base
      ? await engine.open(from.base.slice(), { name: from.name })
      : await engine.create(from.blank!, {});
    try {
      if (from.password !== null) await doc.decrypt(from.password);
      const whole = await replay(doc, from);
      const bytes = await bytesOf(doc, from);
      // The changes of a document with a password are never kept in the clear.
      if (from.password !== null && !(await needsPassword(engine, bytes, from.name))) {
        throw new Error('The copy has no password.');
      }
      return { bytes, whole };
    } finally {
      void doc.close().catch(() => {});
    }
  } catch (e) {
    // The next one gets a new engine: this one may be broken.
    engine.stop();
    throw e;
  }
}

async function replay(doc: OpenDocument, { logs, applied }: Logs) {
  let whole = true;
  for (const [i, log] of logs.entries()) {
    const kept = await applyLog(doc, log);
    // What the engine of the page refused, the user knows of.
    if (i >= applied && kept.length < opsOf(log).length) whole = false;
  }
  return whole;
}

function bytesOf(doc: OpenDocument, { marks, password }: CheckpointSource) {
  if (marks !== null) return doc.annotate(marks);
  return password === null ? doc.save() : doc.save(password);
}

async function needsPassword(engine: Backend, bytes: Uint8Array, name: string) {
  const copy = await engine.open(bytes.slice(), { name });
  const needs = await copy.isPasswordEncrypted();
  void copy.close().catch(() => {});
  return needs;
}
