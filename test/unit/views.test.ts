import { expect, test } from 'vitest';

import type { OpenDocument } from '../../src/core/backend';
import { viewsOf } from '../../src/viewer/views';

const documentWith = (...names: string[]) =>
  ({ listViews: async () => names.map((name, index) => ({ name, index })) }) as unknown as OpenDocument;

test('the whole comes first, and then the sheets', async () => {
  const { whole, parts } = await viewsOf(documentWith('document', 'One', 'Two'));
  expect(whole.index).toBe(0);
  expect(parts.map((v) => v.name)).toEqual(['One', 'Two']);
});

test('a sheet can be called "document" too', async () => {
  const { whole, parts } = await viewsOf(documentWith('document', 'One', 'document'));
  expect(whole.index).toBe(0);
  expect(parts.map((v) => v.index)).toEqual([1, 2]);
});

test('the only view is the whole', async () => {
  const { whole, parts } = await viewsOf(documentWith('page'));
  expect(whole.name).toBe('page');
  expect(parts).toEqual([]);
});

test('a document without a view fails', async () => {
  await expect(viewsOf(documentWith())).rejects.toThrow('nothing to show');
});
