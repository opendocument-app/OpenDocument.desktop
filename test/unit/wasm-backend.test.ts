import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { WasmBackend } from '../../src/core/wasm-backend';

type Request = { id: number; op: string };

/** Stands in for the worker with the engine. The test answers for it. */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: (event: { data: unknown }) => void = () => {};
  onerror: (event: { message: string }) => void = () => {};
  asked: Request[] = [];
  terminate = vi.fn();

  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(message: Request) {
    this.asked.push(message);
  }
  answer(result: unknown) {
    this.onmessage({ data: { id: this.asked.at(-1)!.id, ok: true, result } });
  }
  refuse(name: string, message: string) {
    this.onmessage({ data: { id: this.asked.at(-1)!.id, ok: false, error: { name, message, code: 7 } } });
  }
}

const INFO = { version: '1.2.3', enums: {}, fileTypes: [] };

beforeEach(() => {
  FakeWorker.made = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => void vi.unstubAllGlobals());

async function started() {
  const backend = new WasmBackend();
  const loading = backend.load();
  FakeWorker.made[0].answer(INFO);
  await loading;
  return backend;
}

test('starts the engine once', async () => {
  const backend = await started();
  await backend.load();
  expect(FakeWorker.made).toHaveLength(1);
  expect(FakeWorker.made[0].asked).toHaveLength(1);
  expect(backend.version()).toBe('1.2.3');
});

test('a worker that did not start gives way to another', async () => {
  const backend = new WasmBackend();
  const first = backend.load();
  FakeWorker.made[0].onerror({ message: 'no script' });
  await expect(first).rejects.toThrow('no script');
  expect(FakeWorker.made[0].terminate).toHaveBeenCalled();

  const second = backend.load();
  expect(FakeWorker.made).toHaveLength(2);
  FakeWorker.made[1].answer(INFO);
  await second;
  expect(backend.version()).toBe('1.2.3');
});

test('an error of the engine keeps its name and its code', async () => {
  const backend = await started();
  const opening = backend.open(new Uint8Array(1), {});
  FakeWorker.made[0].refuse('WrongPassword', 'wrong');
  await expect(opening).rejects.toMatchObject({ name: 'WrongPassword', message: 'wrong', code: 7 });
});

test('a stop fails what is open, and its documents wake no new engine', async () => {
  const backend = await started();
  const opening = backend.open(new Uint8Array(1), {});
  FakeWorker.made[0].answer({ handle: 1, fileType: 2 });
  const doc = await opening;
  const saving = doc.save(null);
  doc.close();
  backend.stop();
  await expect(saving).rejects.toMatchObject({ name: 'Closed' });
  // Vitest fails the run for a rejection that nobody hears.
  doc.close();
  await expect(doc.save(null)).rejects.toMatchObject({ name: 'Closed' });
  expect(FakeWorker.made).toHaveLength(1);
});
