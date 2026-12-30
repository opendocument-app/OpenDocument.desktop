import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { OpenDocument } from '../../src/core/backend';
import { applyLog, type SheetOp } from '../../src/viewer/apply-log';

const logOf = (...ops: string[]) => JSON.stringify({ version: 3, ops: ops.map((op) => ({ op })) });
const names = (ops: SheetOp[]) => ops.map(({ op }) => op);

/** A document that refuses the logs with one of these operations. */
function documentThat(refuses: Record<string, Error>) {
  const logs: string[][] = [];
  const doc = {
    async edit(log: string) {
      const ops = names(JSON.parse(log).ops);
      logs.push(ops);
      const refused = ops.find((op) => op in refuses);
      if (refused) throw refuses[refused];
    },
  } as unknown as OpenDocument;
  return { doc, logs };
}

const errorOf = (name: string, message = name) => Object.assign(new Error(message), { name });
const REFUSED = errorOf('UnsupportedOperation');

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

test('a log goes in whole', async () => {
  const { doc, logs } = documentThat({});
  expect(names(await applyLog(doc, logOf('setCell', 'insertRows')))).toEqual(['setCell', 'insertRows']);
  expect(logs).toEqual([['setCell', 'insertRows']]);
});

test('a refused property is left out alone', async () => {
  const { doc } = documentThat({ setStyle: REFUSED });
  const kept = await applyLog(doc, logOf('setText', 'setStyle', 'insertRows'));
  expect(names(kept)).toEqual(['setText', 'insertRows']);
});

test('nothing goes in after a refusal that moves the places', async () => {
  for (const op of ['insertRows', 'setText']) {
    const { doc } = documentThat({ [op]: REFUSED });
    expect(names(await applyLog(doc, logOf('setCell', op, 'setCell')))).toEqual(['setCell']);
  }
});

test('operations that the engine cannot take back go in one by one', async () => {
  const { doc, logs } = documentThat({});
  await applyLog(doc, logOf('setCell', 'deleteRows'));
  expect(logs).toEqual([['setCell'], ['deleteRows']]);
});

test('an engine that crashed gets no more', async () => {
  const crash = errorOf('RuntimeError');
  const { doc, logs } = documentThat({ setCell: crash });
  await expect(applyLog(doc, logOf('setCell', 'setStyle'))).rejects.toBe(crash);
  await expect(applyLog(doc, logOf('setCell', 'deleteRows'))).rejects.toBe(crash);
  expect(logs).toEqual([['setCell', 'setStyle'], ['setCell']]);
});

test('a log that was left half done fails', async () => {
  const half = errorOf('EditError', 'the edit could not be taken back');
  const { doc } = documentThat({ setCell: half });
  await expect(applyLog(doc, logOf('setCell'))).rejects.toBe(half);
});

test('the one operation of a plain text fails whole', async () => {
  const { doc } = documentThat({ setContent: REFUSED });
  await expect(applyLog(doc, logOf('setContent'))).rejects.toBe(REFUSED);
});
