/*
  The styles of the selection: font, size, alignment, lists and indents. The
  colours are in `colour-tools.ts`. The page reports what the selection has,
  and the tools show it.
*/
import { controlsOf, keepFocus } from './controls';
import { NO_OFFERS, type EditOffers } from './edit-offers';
import type { FormatKey, FormatStyle, Page, SelectionStyle, ToggleProperty } from './page';

export function createFormatTools(root: HTMLElement, page: Page) {
  const { find, all } = controlsOf(root);
  const group = find('format');
  /** Each needs a key of `odr.editing.format`. */
  const keyed = all('key');
  const styleBtns = all<HTMLButtonElement>('style');
  const fontSelect = find<HTMLSelectElement>('font');
  const sizeSelect = find<HTMLSelectElement>('size');
  const sizeStepBtns = all<HTMLButtonElement>('size-step');
  const alignBtns = all<HTMLButtonElement>('align');
  const listGroup = find('lists');
  const indentBtns = all<HTMLButtonElement>('indent');
  const labelSelect = find<HTMLSelectElement>('label');
  const restartBtn = find<HTMLButtonElement>('restart');

  const LABELS: Record<string, { label: FormatStyle['listLabel']; name: string }[]> = JSON.parse(labelSelect.dataset.labels ?? '{}');

  let offers = NO_OFFERS;
  /** The size the selection has, in points; none where its runs differ. */
  let size: number | null = null;
  /** The type of list the numbers and bullets are shown for. */
  let shownList: FormatStyle['list'] = null;

  const format = (style: FormatStyle) => page.call('editing.format', style);
  const toggleOf = (b: HTMLElement) => b.dataset.viewerStyle as ToggleProperty;
  const isPressed = (b: HTMLElement) => b.getAttribute('aria-pressed') === 'true';

  function paintStyles(style: SelectionStyle) {
    const pressed: Record<ToggleProperty, boolean> = {
      bold: style.bold === true,
      italic: style.italic === true,
      underline: style.underline === true,
      strikethrough: style.strikethrough === true,
      superscript: style.position === 'super',
      subscript: style.position === 'sub',
      orderedList: style.list === 'ordered',
      unorderedList: style.list === 'unordered',
    };
    for (const b of styleBtns) b.setAttribute('aria-pressed', String(pressed[toggleOf(b)]));
    for (const b of alignBtns) b.setAttribute('aria-pressed', String(style.align === b.dataset.viewerAlign));
  }

  /* The select has the families most computers have, and the one the
     selection is in. */
  function paintFont(font: string) {
    fontSelect.querySelector('[data-own]')?.remove();
    if (font && ![...fontSelect.options].some((o) => o.value === font)) {
      const option = new Option(font, font);
      option.dataset.own = '';
      fontSelect.add(option, 1);
    }
    fontSelect.value = font;
  }

  /* A step is there while the selection has one size and a next one that way. */
  function paintSize(value: string) {
    sizeSelect.value = [...sizeSelect.options].some((o) => o.value === value) ? value : '';
    size = parseFloat(value) || null;
    for (const b of sizeStepBtns) b.disabled = nextSize(Number(b.dataset.viewerSizeStep)) === undefined;
  }

  /** The next of the select's sizes above or below the selection's. */
  function nextSize(step: number) {
    const current = size;
    if (current === null) return undefined;
    const sizes = [...sizeSelect.options].map((o) => parseFloat(o.value)).filter((n) => n > 0);
    return step > 0 ? sizes.find((n) => n > current) : sizes.findLast((n) => n < current);
  }

  /* A slide's list counts through, so it takes no start of its own. */
  function paintList(style: SelectionStyle) {
    const list = style.list ?? null;
    if (list !== shownList || !labelSelect.options.length) {
      labelSelect.replaceChildren(
        new Option('–', ''),
        ...(LABELS[list ?? ''] ?? []).map(({ label, name }) => new Option(name, JSON.stringify(label))),
      );
    }
    shownList = list;
    const label = style.listLabel ? JSON.stringify(style.listLabel) : '';
    labelSelect.value = [...labelSelect.options].some((o) => o.value === label) ? label : '';
    labelSelect.disabled = list === null;
    restartBtn.disabled = !('listStart' in style) || offers.slideLayouts.length > 0;
    restartBtn.setAttribute('aria-pressed', String(typeof style.listStart === 'number'));
  }

  keepFocus(...styleBtns, ...sizeStepBtns, ...alignBtns, ...indentBtns, restartBtn);
  for (const b of styleBtns) b.addEventListener('click', () => page.call('editing.toggle', toggleOf(b)));
  fontSelect.addEventListener('change', () => {
    if (fontSelect.value) format({ font: fontSelect.value });
  });
  sizeSelect.addEventListener('change', () => {
    if (sizeSelect.value) format({ size: sizeSelect.value });
  });
  for (const b of sizeStepBtns) {
    b.addEventListener('click', () => {
      const next = nextSize(Number(b.dataset.viewerSizeStep));
      if (next) format({ size: `${next}pt` });
    });
  }
  for (const b of alignBtns) {
    b.addEventListener('click', () => format({ align: offers.isSheet && isPressed(b) ? null : (b.dataset.viewerAlign as FormatStyle['align']) }));
  }
  // An item of a list moves by a level, any other paragraph by half an inch.
  for (const b of indentBtns) {
    b.addEventListener('click', () => page.call('editing.shiftIndent', Number(b.dataset.viewerIndent) < 0));
  }
  labelSelect.addEventListener('change', () => {
    if (labelSelect.value) format({ listLabel: JSON.parse(labelSelect.value) });
  });
  // A second press lets the item count on from the list before it.
  restartBtn.addEventListener('click', () => format({ listStart: isPressed(restartBtn) ? null : 1 }));

  return {
    offer(next: EditOffers) {
      offers = next;
      const { calls, formats, isSheet } = offers;
      const formattable = calls.includes('format');
      const indents = calls.includes('shiftIndent');
      group.hidden = !formattable;
      for (const el of keyed) el.hidden = !(el.dataset.viewerKey ?? '').split(' ').some((key) => formats.includes(key as FormatKey));
      listGroup.hidden = !(formattable && (formats.includes('list') || indents));
      for (const b of indentBtns) b.hidden = !indents;
      for (const b of alignBtns) b.hidden = isSheet && b.dataset.viewerAlign === 'justify';
    },
    showSelection(style: SelectionStyle) {
      paintStyles(style);
      paintFont(style.font ?? '');
      paintSize(style.size ?? '');
      paintList(style);
    },
  };
}
