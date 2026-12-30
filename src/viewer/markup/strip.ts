/*
  The markup of the edit strip. It is the apps' one: the two colours, bold,
  italic and underline, then the groups - the rest of the text tools; the lists;
  the table; the slide; what goes in at the caret; the lines of a pdf - with a
  thin line before each. Where the row does not fit it never wraps: groups
  close, one at a time, into a button that swaps the row for that group. In a
  wide window undo and redo stay at the end of the row; in a narrow one they are
  in the bar. `data-viewer-in` names a tool's group, `data-viewer-wide` names the
  group whose line it is, and `data-viewer-key` the format keys a tool needs.
*/
import { icon, type IconName } from '../icons';
import { divider, select, tool } from './common';

/* The corner mark of a group button. */
const corner =
  'absolute bottom-1 right-1 h-1.5 w-1.5 bg-current opacity-60 [clip-path:polygon(100%_0,100%_100%,0_100%)]';
const chevron =
  'relative -ml-0.5 flex h-7 w-4 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface';

/* Point sizes that documents often use, as plain numbers. The stepper goes to
   the next of them. */
const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];

const aligns: { align: string; label: string; icon: IconName }[] = [
  { align: 'left', label: 'Align left', icon: 'alignLeft' },
  { align: 'center', label: 'Center', icon: 'alignCenter' },
  { align: 'right', label: 'Align right', icon: 'alignRight' },
  { align: 'justify', label: 'Justify', icon: 'alignJustify' },
];

/* Families that are on most computers or have a stand-in of the same widths.
   The viewer adds the one the selection has. */
const fonts = [
  'Arial', 'Calibri', 'Cambria', 'Courier New', 'Georgia',
  'Liberation Sans', 'Liberation Serif', 'Times New Roman', 'Verdana',
];

/* What marks the items of a list level, as `format({listLabel})` takes it. */
const labels = {
  ordered: [
    { label: { format: 'decimal' }, name: '1, 2, 3' },
    { label: { format: 'decimal_zero' }, name: '01, 02, 03' },
    { label: { format: 'letter_lower' }, name: 'a, b, c' },
    { label: { format: 'letter_upper' }, name: 'A, B, C' },
    { label: { format: 'roman_lower' }, name: 'i, ii, iii' },
    { label: { format: 'roman_upper' }, name: 'I, II, III' },
  ],
  unordered: ['•', '◦', '▪', '–', '✓'].map((bullet) => ({ label: { bullet }, name: bullet })),
};

/* The row and column edits of a sheet. The viewer gives them to the table the
   caret is in where the document is a text. */
const structure: { call: string; where: string; label: string; icon: IconName }[] = [
  { call: 'insertRows', where: 'above', label: 'Insert rows above', icon: 'rowAbove' },
  { call: 'insertRows', where: 'below', label: 'Insert rows below', icon: 'rowBelow' },
  { call: 'deleteRows', where: '', label: 'Delete rows', icon: 'rowDelete' },
  { call: 'insertColumns', where: 'left', label: 'Insert columns left', icon: 'columnLeft' },
  { call: 'insertColumns', where: 'right', label: 'Insert columns right', icon: 'columnRight' },
  { call: 'deleteColumns', where: '', label: 'Delete columns', icon: 'columnDelete' },
];

/* The marks of a pdf, in the names of the annotator, with their first colour.
   The three lines share a button where the row is narrow. */
type Mark = { tool: string; label: string; icon: IconName; color: string };
const highlighter: Mark[] = [{ tool: 'highlight', label: 'Highlight', icon: 'highlighter', color: '#ffe633' }];
const lines: Mark[] = [
  { tool: 'underline', label: 'Underline', icon: 'underline', color: '#e53935' },
  { tool: 'strikeOut', label: 'Strike out', icon: 'strike', color: '#e53935' },
  { tool: 'squiggly', label: 'Squiggly underline', icon: 'squiggle', color: '#e53935' },
];

/* Colours, styles, font, size and alignment. */
const textTools = () => `  <div data-viewer-format hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-in="quick" data-viewer-key="highlight fill" class="flex items-center">
      <button data-viewer-highlight type="button" title="Highlight" aria-label="Highlight" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">
          ${icon('highlighter', 'h-3.5 w-3.5')}
          <span data-viewer-highlight-bar class="mt-0.5 h-1 w-4 rounded-sm"></span>
        </span>
      </button>
      <button data-viewer-fill type="button" title="Fill" aria-label="Fill" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">
          ${icon('fill', 'h-3.5 w-3.5')}
          <span data-viewer-fill-bar class="mt-0.5 h-1 w-4 rounded-sm"></span>
        </span>
      </button>
      <button data-viewer-palette-open="highlight" type="button" title="Highlight colors" aria-label="Highlight colors" aria-haspopup="dialog" class="${chevron}">
        ${icon('chevron', 'h-3 w-3')}
      </button>
      <button data-viewer-palette-open="fill" type="button" title="Fill colors" aria-label="Fill colors" aria-haspopup="dialog" class="${chevron}">
        ${icon('chevron', 'h-3 w-3')}
      </button>
      <input data-viewer-highlight-color type="color" value="#fff59d" tabindex="-1" aria-hidden="true" class="sr-only" />
      <input data-viewer-fill-color type="color" value="#c8e6c9" tabindex="-1" aria-hidden="true" class="sr-only" />
    </span>
    <span data-viewer-in="quick" data-viewer-key="color" class="flex items-center">
      <button data-viewer-text-color type="button" title="Text color" aria-label="Text color" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center text-sm font-semibold leading-none">
          A<span data-viewer-color-bar class="mt-0.5 h-1 w-4 rounded-sm ring-1 ring-outline-variant"></span>
        </span>
      </button>
      <button data-viewer-palette-open="color" type="button" title="Text colors" aria-label="Text colors" aria-haspopup="dialog" class="${chevron}">
        ${icon('chevron', 'h-3 w-3')}
      </button>
      <input data-viewer-color type="color" value="#191c1e" tabindex="-1" aria-hidden="true" class="sr-only" />
    </span>
    <button data-viewer-in="quick" data-viewer-style="bold" type="button" title="Bold" aria-label="Bold" aria-pressed="false" class="${tool}"
      ><span class="font-bold">B</span></button
    >
    <button data-viewer-in="quick" data-viewer-style="italic" type="button" title="Italic" aria-label="Italic" aria-pressed="false" class="${tool}"
      ><span class="italic">I</span></button
    >
    <button data-viewer-in="quick" data-viewer-style="underline" data-viewer-key="underline" type="button" title="Underline" aria-label="Underline" aria-pressed="false" class="${tool}"
      ><span class="underline">U</span></button
    >
    <button data-viewer-group="text" hidden type="button" title="More text tools" aria-label="More text tools" class="${tool} relative">
      <span aria-hidden="true">Aa</span>
      <span aria-hidden="true" class="${corner}"></span>
    </button>
    <span data-viewer-wide="text" class="${divider}"></span>
    <button data-viewer-in="text" data-viewer-style="strikethrough" type="button" title="Strikethrough" aria-label="Strikethrough" aria-pressed="false" class="${tool}"
      ><span class="line-through">S</span></button
    >
    <button data-viewer-in="text" data-viewer-style="superscript" data-viewer-key="position" type="button" title="Superscript" aria-label="Superscript" aria-pressed="false" class="${tool}"
      ><span aria-hidden="true">x<sup class="text-[0.6rem]">2</sup></span></button
    >
    <button data-viewer-in="text" data-viewer-style="subscript" data-viewer-key="position" type="button" title="Subscript" aria-label="Subscript" aria-pressed="false" class="${tool}"
      ><span aria-hidden="true">x<sub class="text-[0.6rem]">2</sub></span></button
    >
    <select data-viewer-font data-viewer-in="text" data-viewer-key="font" title="Font" aria-label="Font" class="${select} w-28">
      <option value="">&ndash;</option>
      ${fonts.map((f) => `<option value="${f}">${f}</option>`).join('')}
    </select>
    <span data-viewer-in="text" data-viewer-key="size" class="ml-1 flex items-center">
      <button data-viewer-wide="text" data-viewer-size-step="-1" disabled type="button" title="Smaller text" aria-label="Smaller text" class="${tool}">&minus;</button>
      <select
        data-viewer-size
        title="Text size"
        aria-label="Text size"
        class="${select} tabular-nums"
      >
        <option value="">&ndash;</option>
        ${sizes.map((s) => `<option value="${s}pt" aria-label="${s} pt">${s}</option>`).join('')}
      </select>
      <button data-viewer-wide="text" data-viewer-size-step="1" disabled type="button" title="Larger text" aria-label="Larger text" class="${tool}">+</button>
    </span>
    <span data-viewer-in="text" data-viewer-key="align" class="ml-1 flex items-center gap-0.5">
      ${aligns
      .map(
        (a) => `
          <button data-viewer-align="${a.align}" type="button" title="${a.label}" aria-label="${a.label}" aria-pressed="false" class="${tool}">
            ${icon(a.icon, 'h-3.5 w-3.5')}
          </button>`,
      )
      .join('')}
    </span>
  </div>`;

const listTools = () => `  <button data-viewer-group="list" hidden type="button" title="Lists and indents" aria-label="Lists and indents" class="${tool} relative">
    ${icon('listBullet', 'h-4 w-4')}
    <span aria-hidden="true" class="${corner}"></span>
  </button>
  <div data-viewer-lists data-viewer-in="list" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="list" class="${divider}"></span>
    <button data-viewer-style="unorderedList" data-viewer-key="list" type="button" title="Bulleted list" aria-label="Bulleted list" aria-pressed="false" class="${tool}">
      ${icon('listBullet', 'h-4 w-4')}
    </button>
    <button data-viewer-style="orderedList" data-viewer-key="list" type="button" title="Numbered list" aria-label="Numbered list" aria-pressed="false" class="${tool}">
      ${icon('listNumber', 'h-4 w-4')}
    </button>
    <button data-viewer-indent="-1" type="button" title="Less indent" aria-label="Less indent" class="${tool}">
      ${icon('outdent', 'h-4 w-4')}
    </button>
    <button data-viewer-indent="1" type="button" title="More indent" aria-label="More indent" class="${tool}">
      ${icon('indent', 'h-4 w-4')}
    </button>
    <select data-viewer-label data-viewer-key="listLabel" data-labels='${JSON.stringify(labels)}' disabled title="Numbers or bullets" aria-label="Numbers or bullets" class="${select} w-20"></select>
    <button data-viewer-restart data-viewer-key="listStart" disabled type="button" title="Restart numbering" aria-label="Restart numbering" aria-pressed="false" class="${tool}">
      ${icon('listRestart', 'h-4 w-4')}
    </button>
  </div>`;

const tableTools = () => `  <button data-viewer-group="table" hidden type="button" title="Table" aria-label="Table" class="${tool} relative">
    ${icon('table', 'h-4 w-4')}
    <span aria-hidden="true" class="${corner}"></span>
  </button>
  <div data-viewer-structure data-viewer-in="table" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="table" class="${divider}"></span>
    ${structure
      .map(
        (s) => `
        <button
          data-viewer-structure-call="${s.call}"
          data-viewer-structure-where="${s.where}"
          type="button"
          title="${s.label}"
          aria-label="${s.label}"
          class="${tool}"
        >
          ${icon(s.icon, 'h-4 w-4')}
        </button>`,
      )
      .join('')}
    <button data-viewer-structure-call="removeTable" type="button" title="Delete table" aria-label="Delete table" class="${tool}">
      ${icon('tableDelete', 'h-4 w-4')}
    </button>
  </div>`;

const slideTools = () => `  <button data-viewer-group="slide" hidden type="button" title="Slides" aria-label="Slides" class="${tool} relative">
    ${icon('slide', 'h-4 w-4')}
    <span aria-hidden="true" class="${corner}"></span>
  </button>
  <div data-viewer-slides data-viewer-in="slide" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="slide" class="${divider}"></span>
    <span data-viewer-slide-only class="flex items-center gap-0.5">
      <button data-viewer-slide-call="insertSlide" type="button" title="New slide" aria-label="New slide" class="${tool}">
        ${icon('slideAdd', 'h-4 w-4')}
      </button>
      <select
        data-viewer-layout
        title="Layout of a new slide"
        aria-label="Layout of a new slide"
        class="mr-1 h-6 max-w-[9rem] cursor-pointer rounded-md border border-transparent bg-transparent py-0 pl-1.5 pr-1 text-xs text-on-surface-variant transition-colors hover:bg-surface"
      >
      </select>
    </span>
    <button data-viewer-slide-call="insertTextBox" type="button" title="Text box" aria-label="Text box" class="${tool}">
      ${icon('textBox', 'h-4 w-4')}
    </button>
    <span data-viewer-slide-only class="flex items-center gap-0.5">
      <button data-viewer-slide-call="moveSlide" data-viewer-slide-step="-1" type="button" title="Move slide up" aria-label="Move slide up" class="${tool}">
        ${icon('chevron', 'h-4 w-4 rotate-180')}
      </button>
      <button data-viewer-slide-call="moveSlide" data-viewer-slide-step="1" type="button" title="Move slide down" aria-label="Move slide down" class="${tool}">
        ${icon('chevron', 'h-4 w-4')}
      </button>
      <button data-viewer-slide-call="removeSlide" type="button" title="Delete slide" aria-label="Delete slide" class="${tool}">
        ${icon('slideDelete', 'h-4 w-4')}
      </button>
    </span>
  </div>`;

/* What goes in at the caret. */
const insertTools = () => `  <button data-viewer-group="insert" hidden type="button" title="Insert" aria-label="Insert" class="${tool} relative">
    ${icon('plus', 'h-4 w-4')}
    <span aria-hidden="true" class="${corner}"></span>
  </button>
  <div data-viewer-inserts data-viewer-in="insert" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="insert" class="${divider}"></span>
    <button data-viewer-insert="picture" type="button" title="Picture" aria-label="Picture" class="${tool}">
      ${icon('image', 'h-4 w-4')}
    </button>
    <button data-viewer-insert="table" type="button" title="Table" aria-label="Table" class="${tool}">
      ${icon('tableAdd', 'h-4 w-4')}
    </button>
    <button data-viewer-insert="comment" type="button" title="Comment" aria-label="Comment" class="${tool}">
      ${icon('comment', 'h-4 w-4')}
    </button>
    <input data-viewer-image type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp" class="hidden" tabindex="-1" aria-hidden="true" />
  </div>`;

const drawTools = () => `  <button data-viewer-group="draw" hidden type="button" title="Draw" aria-label="Draw" class="${tool} relative">
    ${icon('scribble', 'h-4 w-4')}
    <span aria-hidden="true" class="${corner}"></span>
  </button>
  <div data-viewer-drawing data-viewer-in="insert" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="draw" class="${divider}"></span>
    <span class="flex items-center">
      <button data-viewer-draw="pen" type="button" title="Draw" aria-label="Draw" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">
          ${icon('scribble', 'h-3.5 w-3.5')}
          <span data-viewer-pen-bar class="mt-0.5 h-1 w-4 rounded-sm"></span>
        </span>
      </button>
      <button data-viewer-palette-open="pen" type="button" title="Pen colors" aria-label="Pen colors" aria-haspopup="dialog" class="${chevron}">
        ${icon('chevron', 'h-3 w-3')}
      </button>
      <input data-viewer-pen-color type="color" value="#1e88e5" tabindex="-1" aria-hidden="true" class="sr-only" />
    </span>
    <button data-viewer-draw="eraser" type="button" title="Eraser" aria-label="Eraser" aria-pressed="false" class="${tool}">
      ${icon('eraser', 'h-4 w-4')}
    </button>
  </div>`;

/* The marks of a pdf. */
const markTools = () => `  <div data-viewer-mark data-viewer-in="quick" hidden class="flex shrink-0 items-center gap-0.5">
    ${highlighter
      .map(
        (m) => `
        <span class="flex items-center">
          <button data-viewer-tool="${m.tool}" type="button" title="${m.label}" aria-label="${m.label}" aria-pressed="false" class="${tool}">
            <span aria-hidden="true" class="flex flex-col items-center">
              ${icon(m.icon, 'h-3.5 w-3.5')}
              <span data-viewer-tool-bar="${m.tool}" class="mt-0.5 h-1 w-4 rounded-sm"></span>
            </span>
          </button>
          <button
            data-viewer-palette-open="${m.tool}"
            type="button"
            title="${m.label} color"
            aria-label="${m.label} color"
            aria-haspopup="dialog"
            class="${chevron}"
          >
            ${icon('chevron', 'h-3 w-3')}
          </button>
          <input data-viewer-tool-color="${m.tool}" type="color" value="${m.color}" tabindex="-1" aria-hidden="true" class="sr-only" />
        </span>`,
      )
      .join('')}
  </div>
  <button data-viewer-group="lines" hidden type="button" title="Underline and strike out" aria-label="Underline and strike out" class="${tool} relative">
    ${icon('lines', 'h-4 w-4')}
    <span aria-hidden="true" class="${corner}"></span>
  </button>
  <div data-viewer-mark data-viewer-in="lines" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="lines" class="${divider}"></span>
    ${lines
      .map(
        (m) => `
        <span class="flex items-center">
          <button data-viewer-tool="${m.tool}" type="button" title="${m.label}" aria-label="${m.label}" aria-pressed="false" class="${tool}">
            <span aria-hidden="true" class="flex flex-col items-center">
              ${icon(m.icon, 'h-3.5 w-3.5')}
              <span data-viewer-tool-bar="${m.tool}" class="mt-0.5 h-1 w-4 rounded-sm"></span>
            </span>
          </button>
          <button
            data-viewer-palette-open="${m.tool}"
            type="button"
            title="${m.label} color"
            aria-label="${m.label} color"
            aria-haspopup="dialog"
            class="${chevron}"
          >
            ${icon('chevron', 'h-3 w-3')}
          </button>
          <input data-viewer-tool-color="${m.tool}" type="color" value="${m.color}" tabindex="-1" aria-hidden="true" class="sr-only" />
        </span>`,
      )
      .join('')}
  </div>
  <div data-viewer-mark data-viewer-in="quick" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="lines" class="${divider}"></span>
    <span class="flex items-center">
      <button data-viewer-tool="ink" type="button" title="Draw" aria-label="Draw" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">
          ${icon('scribble', 'h-3.5 w-3.5')}
          <span data-viewer-tool-bar="ink" class="mt-0.5 h-1 w-4 rounded-sm"></span>
        </span>
      </button>
      <button data-viewer-palette-open="ink" type="button" title="Pen colors" aria-label="Pen colors" aria-haspopup="dialog" class="${chevron}">
        ${icon('chevron', 'h-3 w-3')}
      </button>
      <input data-viewer-tool-color="ink" type="color" value="#1e88e5" tabindex="-1" aria-hidden="true" class="sr-only" />
    </span>
    <button data-viewer-tool="eraser" type="button" title="Eraser" aria-label="Eraser" aria-pressed="false" class="${tool}">
      ${icon('eraser', 'h-4 w-4')}
    </button>
    <span class="flex items-center">
      <button data-viewer-tool="stamp" type="button" title="Signature" aria-label="Signature" aria-pressed="false" class="${tool}">
        ${icon('signature', 'h-4 w-4')}
      </button>
      <button data-viewer-sign-open type="button" title="Draw a new signature" aria-label="Draw a new signature" aria-haspopup="dialog" class="${chevron}">
        ${icon('chevron', 'h-3 w-3')}
      </button>
    </span>
  </div>`;

const overviewTools = () => `  <div data-viewer-overview-strip data-viewer-in="quick" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-overview-line class="${divider} max-sm:hidden"></span>
    <button data-viewer-overview-open type="button" aria-expanded="false" class="${tool} aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-on-primary">
      ${icon('pages', 'h-4 w-4')}
    </button>
  </div>`;

export const strip = () => `<div
  data-viewer-strip
  hidden
  class="flex shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container px-3 py-1.5 sm:px-4"
>
<div data-viewer-tools role="toolbar" aria-label="Edit tools" class="flex min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]">
  <button data-viewer-back hidden type="button" title="Back to all tools" aria-label="Back to all tools" class="${tool}">
    ${icon('chevron', 'h-4 w-4 rotate-90')}
  </button>
${textTools()}
${listTools()}
${tableTools()}
${slideTools()}
${insertTools()}
${drawTools()}
${markTools()}
${overviewTools()}
</div>
  <span class="hidden shrink-0 items-center gap-0.5 sm:flex">
    <button data-viewer-undo type="button" disabled title="Undo" aria-label="Undo" class="${tool}">
      ${icon('undo', 'h-4 w-4')}
    </button>
    <button data-viewer-redo type="button" disabled title="Redo" aria-label="Redo" class="${tool}">
      ${icon('redo', 'h-4 w-4')}
    </button>
  </span>
</div>`;
