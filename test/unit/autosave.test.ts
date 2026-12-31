import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { createAutosave } from '../../src/viewer/autosave';

const SECOND = 1000;

const hosted = () => ({
  busy: vi.fn(async () => false),
  read: vi.fn(async (): Promise<string | null> => 'changes'),
  keep: vi.fn(async (_id: string, _changes: string, _time: number) => true),
  drop: vi.fn(),
  hold: vi.fn(() => () => {}),
  failed: vi.fn(),
  works: vi.fn(),
});
const hostWith = (more: Partial<ReturnType<typeof hosted>> = {}) => ({ ...hosted(), ...more });

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('keeps the changes five seconds after the last one', async () => {
  const host = hostWith();
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(3 * SECOND);
  autosave.changed();
  await pass(4.9 * SECOND);
  expect(host.keep).not.toHaveBeenCalled();
  await pass(0.2 * SECOND);
  expect(host.keep).toHaveBeenCalledOnce();
  expect(autosave.pending()).toBe(false);
  await pass(120 * SECOND);
  expect(host.keep).toHaveBeenCalledOnce();
});

test('waits no longer than half a minute while changes go on', async () => {
  const host = hostWith();
  const autosave = createAutosave(host);
  for (let second = 0; second < 29; second++) {
    autosave.changed();
    await pass(SECOND);
  }
  expect(host.keep).not.toHaveBeenCalled();
  autosave.changed();
  await pass(1.1 * SECOND);
  expect(host.keep).toHaveBeenCalledOnce();
});

test('rests nine times as long as a checkpoint took', async () => {
  const slow = () => new Promise<boolean>((done) => setTimeout(() => done(true), 2 * SECOND));
  const host = hostWith({ keep: vi.fn(slow) });
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(7 * SECOND);
  autosave.changed();
  await pass(17.9 * SECOND);
  expect(host.keep).toHaveBeenCalledTimes(1);
  await pass(0.2 * SECOND);
  expect(host.keep).toHaveBeenCalledTimes(2);
});

test('keeps a change that came while it was busy with the one before', async () => {
  let done = (_whole: boolean) => {};
  const host = hostWith({ keep: vi.fn(() => new Promise<boolean>((resolve) => (done = resolve))) });
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(5 * SECOND);
  autosave.changed();
  done(true);
  await pass(0);
  expect(autosave.pending()).toBe(true);
  await pass(5 * SECOND);
  expect(host.keep).toHaveBeenCalledTimes(2);
});

test('waits for a stroke or a composition, but not for ever', async () => {
  const host = hostWith({ busy: vi.fn(async () => true) });
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(29 * SECOND);
  expect(host.keep).not.toHaveBeenCalled();
  await pass(2 * SECOND);
  expect(host.keep).toHaveBeenCalledOnce();
});

test('keeps at once when the page goes to the background', async () => {
  const host = hostWith({ busy: vi.fn(async () => true) });
  const autosave = createAutosave(host);
  autosave.now();
  await pass(0);
  expect(host.keep).not.toHaveBeenCalled();
  autosave.changed();
  autosave.now();
  await pass(0);
  expect(host.keep).toHaveBeenCalledOnce();
});

test('says once that it fails, and that it works again', async () => {
  const keep = vi.fn(async () => true);
  keep.mockRejectedValueOnce(new Error('disk full')).mockRejectedValueOnce(new Error('disk full'));
  const host = hostWith({ keep });
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(36 * SECOND);
  expect(keep).toHaveBeenCalledTimes(2);
  expect(host.failed).toHaveBeenCalledOnce();
  expect(host.works).not.toHaveBeenCalled();
  await pass(31 * SECOND);
  expect(keep).toHaveBeenCalledTimes(3);
  expect(host.failed).toHaveBeenCalledOnce();
  expect(host.works).toHaveBeenCalledOnce();
});

test('a save during a checkpoint leaves none behind', async () => {
  let done = (_whole: boolean) => {};
  const host = hostWith({ keep: vi.fn(() => new Promise<boolean>((resolve) => (done = resolve))) });
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(5 * SECOND);
  const [id] = host.keep.mock.calls[0];
  autosave.forget();
  host.drop.mockClear();
  done(true);
  await pass(0);
  expect(host.drop).toHaveBeenCalledExactlyOnceWith(id);
});

test('a document that moves away keeps its checkpoint', async () => {
  const free = vi.fn();
  const host = hostWith({ hold: vi.fn(() => free) });
  const autosave = createAutosave(host);
  autosave.changed();
  await pass(5 * SECOND);
  autosave.leave();
  expect(free).toHaveBeenCalledOnce();
  expect(host.drop).not.toHaveBeenCalled();
});
