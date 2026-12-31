import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Backend } from '../../src/core/backend';
import { makeCheckpoint } from '../../src/viewer/checkpoint';

const BYTES = new Uint8Array([1]);
const LOG = JSON.stringify({ version: 3, ops: [{ op: 'setCell' }] });
const source = { name: 'a.ods', base: BYTES, blank: undefined, logs: [LOG], applied: 0, marks: null, password: null };

/** An engine with one document, which does what `doc` says. */
function engineWith(doc: object = {}) {
  const document = {
    decrypt: async () => {},
    edit: async () => {},
    save: vi.fn(async () => BYTES),
    isPasswordEncrypted: async () => true,
    close: async () => {},
    ...doc,
  };
  const stop = vi.fn();
  return { engine: { load: async () => {}, open: async () => document, stop } as unknown as Backend, document, stop };
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

test('the changes of a document with a password keep it', async () => {
  const { engine, document } = engineWith();
  await makeCheckpoint(engine, { ...source, password: 'secret' });
  expect(document.save).toHaveBeenCalledExactlyOnceWith('secret');
});

test('they are never kept in the clear', async () => {
  const { engine, stop } = engineWith({ isPasswordEncrypted: async () => false });
  await expect(makeCheckpoint(engine, { ...source, password: 'secret' })).rejects.toThrow('no password');
  expect(stop).toHaveBeenCalledOnce();
});

test('says where changes are missing that the user does not know of', async () => {
  const refuses = { edit: () => Promise.reject(new Error('refused')) };
  expect(await makeCheckpoint(engineWith().engine, source)).toMatchObject({ whole: true });
  expect(await makeCheckpoint(engineWith(refuses).engine, source)).toMatchObject({ whole: false });
  // The engine of the page refused them too, so the user was told.
  expect(await makeCheckpoint(engineWith(refuses).engine, { ...source, applied: 1 })).toMatchObject({ whole: true });
});

test('an engine that stops while the copies close fails nothing', async () => {
  const { engine } = engineWith({ close: () => Promise.reject(new Error('Closed')) });
  await makeCheckpoint(engine, { ...source, password: 'secret' });
  // Vitest fails the run for a rejection that nobody hears.
  await new Promise((resolve) => setTimeout(resolve, 20));
});
