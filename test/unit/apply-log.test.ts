import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { OpenDocument, RefusedEdit } from '../../src/core/backend';
import { applyLog } from '../../src/viewer/apply-log';

const LOG = JSON.stringify({ version: 3, ops: [{ op: 'setCell' }, { op: 'setStyle' }, { op: 'insertRows' }] });
const documentThat = (editFitting: () => Promise<RefusedEdit[]>) => ({ editFitting }) as unknown as OpenDocument;

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

test('gives the operations that the engine took', async () => {
  expect(await applyLog(documentThat(async () => []), LOG)).toHaveLength(3);
  const refused = [{ index: 1, op: 'setStyle', message: 'refused' }];
  expect(await applyLog(documentThat(async () => refused), LOG)).toEqual([{ op: 'setCell' }, { op: 'insertRows' }]);
});

test('fails where the engine does', async () => {
  const crash = new Error('crash');
  await expect(applyLog(documentThat(() => Promise.reject(crash)), LOG)).rejects.toBe(crash);
});
