/*
  Runs the WebAssembly core off the main thread. A large pdf takes seconds to
  render, and the window must stay responsive meanwhile.

  The worker holds the open documents by a number. The main thread sends
  `{id, op, ...}` and gets `{id, ok, result}` or `{id, ok: false, error}`.
*/
/// <reference lib="webworker" />

import type { Content, Document, HtmlConfig, Odr, OdrError, OpenOptions } from '@opendocument/odr-core';

// Imported by URL, from the copy that `scripts/sync-odr.mjs` makes. The glue
// finds `odr-core.wasm` beside itself.
const ODR_ENTRY = `/odr/${__ODR_VERSION__}/index.js`;

/** The calls that a document takes over the worker boundary. */
const DOCUMENT_CALLS = [
  'isPasswordEncrypted',
  'decrypt',
  'meta',
  'isEditable',
  'isSavable',
  'isAnnotatable',
  'permissions',
  'listViews',
  'render',
  'read',
  'edit',
  'recalculate',
  'save',
  'annotate',
] as const;
export type DocumentCall = (typeof DOCUMENT_CALLS)[number];

export type EngineRequest =
  | { op: 'load' }
  | { op: 'detect'; bytes: Uint8Array; name?: string }
  | { op: 'open'; bytes: Uint8Array; options: OpenOptions }
  | { op: 'create'; fileType: number; config: HtmlConfig }
  | { op: 'close'; handle: number }
  | { op: 'call'; handle: number; method: DocumentCall; args: unknown[] };

let odr: Odr | null = null;
const documents = new Map<number, Document>();

function engine() {
  if (!odr) throw new Error('The engine is not loaded.');
  return odr;
}

let nextHandle = 1;

function keep(document: Document) {
  const handle = nextHandle++;
  documents.set(handle, document);
  return { handle, fileType: document.fileType };
}

async function run(message: EngineRequest): Promise<unknown> {
  switch (message.op) {
    case 'load': {
      if (!odr) {
        const module = await import(/* @vite-ignore */ new URL(ODR_ENTRY, self.location.origin).href);
        odr = (await module.Odr.load()) as Odr;
      }
      return { version: odr.version(), enums: odr.enums, fileTypes: odr.fileTypes() };
    }
    case 'detect':
      return engine().detect(message.bytes, message.name).fileTypes;
    case 'open':
      return keep(engine().open(message.bytes, message.options));
    case 'create':
      return keep(engine().create(message.fileType, message.config));
    case 'close': {
      documents.get(message.handle)?.close();
      documents.delete(message.handle);
      return undefined;
    }
    case 'call': {
      const document = documents.get(message.handle);
      if (!document) throw Object.assign(new Error('The document is closed.'), { name: 'Closed' });
      if (!DOCUMENT_CALLS.includes(message.method)) throw new Error(`No call ${message.method}.`);
      const method = document[message.method] as (...args: unknown[]) => unknown;
      const result = method.apply(document, message.args);
      // The type of an encrypted Office file is known only now.
      if (message.method === 'decrypt') return document.fileType;
      // A call that returns the document itself has nothing to send back.
      return result === document ? undefined : result;
    }
    default:
      throw new Error(`No operation ${(message as { op: unknown }).op}.`);
  }
}

const isContent = (result: unknown): result is Content =>
  typeof result === 'object' && result !== null && 'bytes' in result && result.bytes instanceof Uint8Array;

self.onmessage = async (event: MessageEvent) => {
  const { id } = event.data;
  try {
    const result = await run(event.data);
    const transfer: Transferable[] = [];
    if (result instanceof Uint8Array) transfer.push(result.buffer as ArrayBuffer);
    // `read` gives `{bytes, mimeType}`, the bytes in a buffer of their own.
    else if (isContent(result)) transfer.push(result.bytes.buffer as ArrayBuffer);
    self.postMessage({ id, ok: true, result }, transfer);
  } catch (e) {
    const { name, message, code }: Partial<OdrError> = e instanceof Error ? e : new Error(String(e));
    self.postMessage({ id, ok: false, error: { name, message, code } });
  }
};
