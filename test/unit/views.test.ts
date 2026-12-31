import { expect, test } from 'vitest';

import type { Backend, OpenDocument } from '../../src/core/backend';
import { viewsOf } from '../../src/viewer/views';

const KINDS = { document: 0, sheet: 2 };
const engine = { enums: () => ({ HtmlViewKind: KINDS }) } as unknown as Backend;
const documentWith = (...views: [name: string, kind: keyof typeof KINDS][]) =>
  ({
    listViews: async () => views.map(([name, kind], index) => ({ name, index, kind: KINDS[kind] })),
  }) as unknown as OpenDocument;

test('the whole comes first, and then the sheets', async () => {
  const { whole, parts } = await viewsOf(engine, documentWith(['document', 'document'], ['One', 'sheet'], ['Two', 'sheet']));
  expect(whole.index).toBe(0);
  expect(parts.map((v) => v.name)).toEqual(['One', 'Two']);
});

test('a sheet can be called "document" too', async () => {
  const { whole, parts } = await viewsOf(engine, documentWith(['document', 'document'], ['One', 'sheet'], ['document', 'sheet']));
  expect(whole.index).toBe(0);
  expect(parts.map((v) => v.index)).toEqual([1, 2]);
});

test('the only view is the whole', async () => {
  const { whole, parts } = await viewsOf(engine, documentWith(['page', 'document']));
  expect(whole.name).toBe('page');
  expect(parts).toEqual([]);
});

test('a document without a view fails', async () => {
  await expect(viewsOf(engine, documentWith())).rejects.toThrow('nothing to show');
});
