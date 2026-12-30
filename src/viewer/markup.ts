/*
  The markup of a pane of the window, ported from the viewer of the website
  (`src/components/viewer/Chrome.astro`, `AppHome.astro` and `pages/web.astro`).
  The viewer finds every control by its `data-viewer-*` attribute.

  The start screen is the web app's one, without samples: its recent
  documents come from the desktop's own list. A document can have one tab for
  each sheet.

  The strip is the apps' one: the two colours, bold, italic and underline, then
  the groups - the rest of the text tools; the lists; the table; the slide;
  what goes in at the caret; the lines of a pdf - with a thin line before each. Where the row does not fit it never wraps: groups close, one at a
  time, into a button that swaps the row for that group. In a wide window undo
  and redo stay at the end of the row; in a narrow one they are in the bar.
  `data-viewer-in` names a tool's group, `data-viewer-wide` names the group
  whose line it is, and `data-viewer-key` the format keys a tool needs.
*/
import { icon, logo, type IconName } from './icons';

const chevron =
  'relative -ml-0.5 flex h-7 w-4 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface';
const divider = 'mx-0.5 sm:mx-1.5 h-5 w-px shrink-0 bg-outline-variant';
/* The corner mark of a group button. */
const corner =
  'absolute bottom-1 right-1 h-1.5 w-1.5 bg-current opacity-60 [clip-path:polygon(100%_0,100%_100%,0_100%)]';
const round =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline transition-colors hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
/* Round in a narrow window, and with its word in a wide one. */
const pill =
  'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-outline text-xs font-medium transition-colors hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
const tool =
  'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-transparent px-1.5 text-sm leading-none transition-colors hover:bg-surface aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary disabled:opacity-40';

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

const select =
  'h-6 cursor-pointer rounded-md border border-transparent bg-transparent py-0 pl-1.5 pr-1 text-xs text-on-surface-variant transition-colors hover:bg-surface disabled:opacity-40';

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

/*
  The new documents of the start screen, by type, as on the web app
  (`src/components/viewer/AppHome.astro`). Each type has the formats the
  engine can make for it, the OpenDocument format first. The page of a type
  makes the first format; the chips under it choose.
*/
type Kind = 'text' | 'sheet' | 'slide' | 'draw';
export const BLANKS: { kind: Kind; label: string; formats: { ext: string; app: string }[] }[] = [
  {
    kind: 'text',
    label: 'Text document',
    formats: [
      { ext: 'odt', app: 'OpenDocument' },
      { ext: 'docx', app: 'Word' },
    ],
  },
  {
    kind: 'sheet',
    label: 'Spreadsheet',
    formats: [
      { ext: 'ods', app: 'OpenDocument' },
      { ext: 'xlsx', app: 'Excel' },
    ],
  },
  {
    kind: 'slide',
    label: 'Presentation',
    formats: [
      { ext: 'odp', app: 'OpenDocument' },
      { ext: 'pptx', app: 'PowerPoint' },
    ],
  },
  {
    kind: 'draw',
    label: 'Drawing',
    formats: [{ ext: 'odg', app: 'OpenDocument' }],
  },
];

/* A drawing has no colour of its own in the brand, so it is grey. */
const band: Record<Kind, string> = {
  text: 'bg-brand-text',
  sheet: 'bg-brand-sheet',
  slide: 'bg-brand-slide',
  draw: 'bg-on-surface-variant',
};
const ink: Record<Kind, string> = {
  text: 'text-brand-text',
  sheet: 'text-brand-sheet',
  slide: 'text-brand-slide',
  draw: 'text-on-surface-variant',
};

/* The colour of a file by its kind, as the tiles show it. */
export function toneOf(name: string) {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (/^(ods|ots|fods|xlsx|xlsm|xltx|xltm|xls|xlt|csv|numbers)$/.test(ext)) return ink.sheet;
  if (/^(odp|otp|fodp|pptx|pptm|potx|potm|ppsx|ppsm|ppt|pot|pps|key)$/.test(ext)) return ink.slide;
  if (ext === 'pdf') return 'text-brand-pdf';
  if (/^(odg|otg|fodg|txt|md|markdown)$/.test(ext)) return ink.draw;
  return ink.text;
}

/* The page drawn on a tile: lines of text, a grid, two slides, or shapes. */
function page(kind: Kind) {
  switch (kind) {
    case 'text':
      return `<span class="flex flex-col gap-2 p-[14%]">
        <span class="h-2 w-1/2 rounded bg-surface-variant"></span>
        <span class="mt-1 h-1.5 w-full rounded bg-surface-variant/70"></span>
        <span class="h-1.5 w-full rounded bg-surface-variant/70"></span>
        <span class="h-1.5 w-4/5 rounded bg-surface-variant/70"></span>
      </span>`;
    case 'sheet':
      return `<span class="grid grid-cols-3 gap-px p-[14%]">${Array.from(
        { length: 12 },
        (_, i) => `<span class="h-3 rounded-[2px] ${i < 3 ? 'bg-brand-sheet/25' : 'bg-surface-variant/70'}"></span>`,
      ).join('')}</span>`;
    case 'slide':
      return `<span class="flex flex-col gap-2 p-[14%]">
        <span class="flex aspect-video w-full flex-col items-center justify-center gap-1.5 rounded-[3px] border border-outline-variant">
          <span class="h-1.5 w-1/2 rounded bg-brand-slide/40"></span>
          <span class="h-1 w-1/3 rounded bg-surface-variant"></span>
        </span>
        <span class="aspect-video w-full rounded-[3px] border border-outline-variant/60"></span>
      </span>`;
    case 'draw':
      return `<span class="flex flex-col items-center gap-2 p-[14%]">
        <svg viewBox="0 0 40 32" class="mt-2 w-4/5 text-surface-variant" aria-hidden="true">
          <circle cx="12" cy="12" r="8" fill="currentColor" />
          <rect x="18" y="14" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
        </svg>
        <span class="h-1.5 w-1/2 rounded bg-surface-variant/70"></span>
      </span>`;
  }
}

function tile(t: (typeof BLANKS)[number]) {
  const first = t.formats[0].ext;
  const name = t.label.toLowerCase();
  return `
<div class="flex flex-col gap-2.5">
  <button data-viewer-blank="${first}" type="button" title="A new ${name} (${first.toUpperCase()})" class="group rounded-xl text-left outline-offset-4">
    <span class="relative block aspect-[4/5] w-full overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-sm transition group-hover:-translate-y-0.5 group-hover:border-primary group-hover:shadow-md motion-reduce:group-hover:translate-y-0">
      <span class="block h-1.5 w-full ${band[t.kind]}"></span>
      ${page(t.kind)}
      <span class="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-on-primary opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">${icon('plus', 'h-4 w-4')}</span>
    </span>
  </button>
  <div class="px-0.5">
    <p class="text-sm font-medium">${t.label}</p>
    <div class="mt-1.5 flex flex-wrap gap-1.5">
      ${t.formats
        .map(
          (f) =>
            `<button data-viewer-blank="${f.ext}" type="button" title="A new ${name} for ${f.app} (${f.ext.toUpperCase()})" class="rounded-full border border-outline-variant px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide transition-colors hover:border-current hover:bg-surface-container ${ink[t.kind]}">${f.ext}</button>`,
        )
        .join('')}
    </div>
  </div>
</div>`;
}

const barClass = 'flex shrink-0 items-center gap-3 border-b border-outline-variant bg-surface-container px-3 py-2';

/* What a bar shows without a document: the name of the app, and the tabs. */
const home = () => `
  <div data-viewer-home class="flex h-7 shrink-0 items-center gap-2 font-semibold tracking-tight">
    ${logo('h-7 w-7')}
    <span class="hidden text-sm sm:inline [[data-tabs]_&]:hidden">OpenDocument&nbsp;Reader</span>
  </div>
  <div data-shell-tabs class="flex min-w-0 flex-1 empty:hidden"></div>`;

function bar() {
  return `
<div class="${barClass}">
  ${home()}
  <div data-viewer-open hidden class="flex min-w-0 flex-1 items-center gap-3">
    <span data-viewer-kind="h-2.5 w-2.5 shrink-0 rounded-full bg-current [[data-tabs]_&]:hidden" class="h-2.5 w-2.5 shrink-0 rounded-full bg-current"></span>
    <button data-viewer-up hidden type="button" class="${round}">${icon('chevron', 'h-4 w-4 rotate-90')}</button>
    <p data-viewer-filename class="min-w-0 flex-1 truncate text-sm font-medium [[data-tabs]_&]:hidden"></p>
    <div data-viewer-tabs class="flex min-w-0 empty:hidden [[data-tabs]_&]:flex-1"></div>

    <button data-viewer-find-open hidden type="button" title="Search this document" aria-label="Search this document" aria-expanded="false" class="${round}">${icon('search')}</button>

    <button
      data-viewer-overview-open
      hidden
      type="button"
      aria-expanded="false"
      class="${round} aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-on-primary"
    >
      ${icon('pages', 'h-4 w-4')}
    </button>

    <button data-viewer-present hidden type="button" title="Present from this slide" aria-label="Present from this slide" class="${round}">${icon('present')}</button>

    <!-- Larger text that wraps anew. Only a text document has it. Pressed
         while its popup is open. -->
    <button data-viewer-scale-open hidden type="button" title="Text size for reading" aria-label="Text size for reading" aria-expanded="false" aria-haspopup="dialog" class="${round} aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-on-primary">
      <span aria-hidden="true" class="text-xs font-semibold leading-none">A<span class="text-[0.6rem]">A</span></span>
    </button>

    <!-- The magnifier tells this zoom of the page from the size of the text,
         which has letters. -->
    <div data-viewer-zoom hidden class="flex shrink-0 items-center gap-0.5">
      <button data-viewer-zoom-out type="button" aria-label="Zoom out" title="Zoom out" class="${round}">${icon('zoomOut')}</button>
      <button data-viewer-zoom-level type="button" title="Zoom: fit to window" class="min-w-[3.25rem] rounded-full px-1 py-1 text-xs font-medium tabular-nums transition-colors hover:bg-surface">100%</button>
      <button data-viewer-zoom-in type="button" aria-label="Zoom in" title="Zoom in" class="${round}">${icon('zoomIn')}</button>
    </div>

    <button data-viewer-print type="button" title="Print" aria-label="Print" class="${round}">${icon('printer')}</button>
    <span data-viewer-history hidden class="flex shrink-0 items-center gap-0.5 sm:hidden">
      <button data-viewer-undo type="button" disabled title="Undo" aria-label="Undo" class="${round}">
        ${icon('undo', 'h-4 w-4')}
      </button>
      <button data-viewer-redo type="button" disabled title="Redo" aria-label="Redo" class="${round}">
        ${icon('redo', 'h-4 w-4')}
      </button>
    </span>
    <button data-viewer-save hidden disabled type="button" title="Save" class="${pill} sm:px-3">
      ${icon('save', 'h-4 w-4 sm:hidden')}
      <span class="sr-only sm:not-sr-only">Save</span>
    </button>
    <button data-viewer-pen hidden type="button" aria-pressed="false" class="${pill}">
      <span data-viewer-pen-icon class="flex">
        <span data-viewer-pen-edit class="flex">${icon('pencil', 'h-4 w-4')}</span>
        <span data-viewer-pen-mark hidden class="flex">${icon('highlighter', 'h-4 w-4')}</span>
      </span>
      <span data-viewer-pen-done hidden class="sr-only sm:not-sr-only">Done</span>
    </button>
  </div>
</div>

<div data-viewer-find hidden class="flex shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container px-4 py-1.5">
  ${icon('search', 'h-4 w-4 shrink-0 text-on-surface-variant')}
  <input data-viewer-find-text type="search" aria-label="Search for" placeholder="Search" autocomplete="off" spellcheck="false" class="h-7 min-w-0 flex-1 rounded-full border border-outline bg-surface px-3 text-sm outline-none focus:border-primary" />
  <p data-viewer-find-count aria-live="polite" class="shrink-0 text-xs tabular-nums text-on-surface-variant"></p>
  <button data-viewer-find-previous type="button" disabled title="Previous hit (Shift+Enter)" aria-label="Previous hit" class="${round}">${icon('chevron', 'h-4 w-4 rotate-180')}</button>
  <button data-viewer-find-next type="button" disabled title="Next hit (Enter)" aria-label="Next hit" class="${round}">${icon('chevron')}</button>
  <button data-viewer-find-close type="button" title="Close the search (Escape)" aria-label="Close the search" class="${round}">${icon('close')}</button>
</div>

<div
  data-viewer-strip
  hidden
  class="flex shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container px-3 py-1.5 sm:px-4"
>
<div data-viewer-tools role="toolbar" aria-label="Edit tools" class="flex min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]">
  <button data-viewer-back hidden type="button" title="Back to all tools" aria-label="Back to all tools" class="${tool}">
    ${icon('chevron', 'h-4 w-4 rotate-90')}
  </button>
  <div data-viewer-format hidden class="flex shrink-0 items-center gap-0.5">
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
  </div>
  <button data-viewer-group="list" hidden type="button" title="Lists and indents" aria-label="Lists and indents" class="${tool} relative">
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
  </div>
  <button data-viewer-group="table" hidden type="button" title="Table" aria-label="Table" class="${tool} relative">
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
  </div>
  <button data-viewer-group="slide" hidden type="button" title="Slides" aria-label="Slides" class="${tool} relative">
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
  </div>
  <button data-viewer-group="insert" hidden type="button" title="Insert" aria-label="Insert" class="${tool} relative">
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
  </div>
  <button data-viewer-group="draw" hidden type="button" title="Draw" aria-label="Draw" class="${tool} relative">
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
  </div>
  <div data-viewer-mark data-viewer-in="quick" hidden class="flex shrink-0 items-center gap-0.5">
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
  </div>
  <div data-viewer-overview-strip data-viewer-in="quick" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-overview-line class="${divider} max-sm:hidden"></span>
    <button data-viewer-overview-open type="button" aria-expanded="false" class="${tool} aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-on-primary">
      ${icon('pages', 'h-4 w-4')}
    </button>
  </div>
</div>
  <span class="hidden shrink-0 items-center gap-0.5 sm:flex">
    <button data-viewer-undo type="button" disabled title="Undo" aria-label="Undo" class="${tool}">
      ${icon('undo', 'h-4 w-4')}
    </button>
    <button data-viewer-redo type="button" disabled title="Redo" aria-label="Redo" class="${tool}">
      ${icon('redo', 'h-4 w-4')}
    </button>
  </span>
</div>

<!-- What the comment button opens. The comment goes where the caret is; after
     that its text is edited in the page. -->
<form data-viewer-comment hidden class="flex shrink-0 flex-wrap items-center gap-2 border-b border-outline-variant bg-surface-container px-4 py-1.5">
  <input data-viewer-comment-text required aria-label="Comment" placeholder="Comment" autocomplete="off" class="h-7 min-w-40 flex-1 rounded-full border border-outline bg-surface px-3 text-sm outline-none focus:border-primary" />
  <input data-viewer-comment-author aria-label="Your name" placeholder="Your name" autocomplete="name" class="h-7 w-32 rounded-full border border-outline bg-surface px-3 text-sm outline-none focus:border-primary" />
  <button type="submit" class="h-7 rounded-full bg-primary px-3 text-xs font-medium text-on-primary transition-opacity hover:opacity-90">Add</button>
  <button data-viewer-comment-close type="button" title="Close (Escape)" aria-label="Close the comment" class="${round}">${icon('close')}</button>
</form>

<!-- The signature pad. White in both themes, as the page it goes on is. -->
<dialog data-viewer-sign aria-label="Draw your signature" class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-outline-variant bg-surface p-4 text-on-surface shadow-xl backdrop:bg-black/40">
  <p class="text-sm font-medium">Draw your signature</p>
  <canvas data-viewer-sign-pad class="mt-3 h-44 w-full touch-none rounded-xl border border-outline bg-white"></canvas>
  <label class="mt-3 flex items-center gap-2 text-xs text-on-surface-variant">
    <input data-viewer-sign-keep type="checkbox" />
    Keep it on this computer for next time
  </label>
  <p class="mt-2 text-xs text-on-surface-variant">Ink on the page, not a digital signature.</p>
  <div class="mt-4 flex justify-end gap-2 text-sm font-medium">
    <button data-viewer-sign-clear type="button" class="mr-auto rounded-full px-3 py-1.5 transition-colors hover:bg-surface-container">Clear</button>
    <button data-viewer-sign-cancel type="button" class="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-container">Cancel</button>
    <button data-viewer-sign-done disabled type="button" class="rounded-full bg-primary px-4 py-1.5 text-on-primary transition-opacity hover:opacity-90 disabled:opacity-40">Done</button>
  </div>
</dialog>

<!-- While the signature tool is armed. It lets go once the signature is
     placed, and this goes with it. -->
<p data-viewer-sign-toast hidden role="status" class="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-md bg-on-surface px-4 py-2.5 text-sm text-surface shadow-lg">Tap where the signature goes.</p>

<!-- The way out of a slide show. -->
<button data-viewer-present-stop hidden type="button" title="End the slide show (Escape)" aria-label="End the slide show" class="fixed right-3 top-3 z-[60] flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white">${icon('close', 'h-5 w-5')}</button>

<!-- What the text size button opens, under it: a popup rather than a bar, so
     the page keeps its room. It changes what is shown here, never the sizes
     in the file. Ten steps from 75% to 300%, as in the apps; the size is kept
     on this computer for the next text document. A press elsewhere, Escape or
     the button closes it. -->
<div data-viewer-scale hidden role="dialog" aria-label="Text size" class="fixed z-50 w-64 rounded-xl border border-outline-variant bg-surface p-3 text-on-surface shadow-lg">
  <p class="text-xs text-on-surface-variant">Text size for reading. The file keeps its own.</p>
  <div class="mt-2 flex items-center justify-center gap-1">
    <button data-viewer-scale-step="-1" type="button" title="Smaller text" aria-label="Smaller text" class="${round}">&minus;</button>
    <button data-viewer-scale-level type="button" title="Text size: reset to 100%" class="min-w-[3.25rem] rounded-full px-1 py-1 text-xs font-medium tabular-nums transition-colors hover:bg-surface-container">100%</button>
    <button data-viewer-scale-step="1" type="button" title="Larger text" aria-label="Larger text" class="${round}">+</button>
  </div>
</div>

<div data-viewer-palette hidden role="dialog" aria-label="Colors" class="fixed z-50 w-[17.5rem] rounded-xl border border-outline-variant bg-surface p-3 shadow-lg"></div>

<p data-viewer-alert hidden class="shrink-0 border-b border-outline-variant px-4 py-2 text-xs leading-relaxed"></p>
<p data-viewer-stale hidden class="shrink-0 border-b border-outline-variant bg-surface-variant/40 px-4 py-2 text-xs leading-relaxed text-on-surface-variant"></p>
<p data-viewer-cut hidden class="shrink-0 border-b border-outline-variant bg-surface-variant/40 px-4 py-2 text-xs leading-relaxed text-on-surface-variant"></p>`;
}

/* What a pane shows without a document. The whole of it takes a drop; its
   border is transparent until a file is dragged over it. */
const panel = (icon: string, title: string, rest: string) => `
<div data-viewer-panel class="h-full">
  <div data-viewer-zone class="h-full overflow-y-auto border-2 border-transparent transition-colors">
    <div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <div class="flex items-center">
        ${icon}
        <div class="min-w-0">
          <h1 data-viewer-status class="text-2xl font-semibold tracking-tight">${title}</h1>
          <p data-viewer-hint class="mt-1 text-sm text-on-surface-variant"></p>
        </div>
      </div>
${rest}
    </div>
  </div>
</div>`;

/* A document that opens, or asks for its password. */
const openingPanel = () =>
  panel(
    `<div data-viewer-spinner class="mr-4 h-8 w-8 shrink-0 animate-spin rounded-full border-[3px] border-outline-variant border-t-primary"></div>
        <span data-viewer-lock hidden class="mr-4 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">${icon('lock', 'h-5 w-5')}</span>`,
    '',
    `
      <form data-viewer-password hidden class="mt-6 flex w-full max-w-sm flex-col gap-3">
        <input data-viewer-password-input aria-label="Password" type="password" autocomplete="off" spellcheck="false" placeholder="Password" class="w-full rounded-full border border-outline-variant bg-surface px-4 py-2.5 text-sm outline-none focus:border-primary" />
        <div class="flex items-center gap-3">
          <button type="submit" class="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary transition-opacity hover:opacity-90">Open</button>
          <button data-viewer-password-cancel type="button" class="rounded-full border border-outline-variant px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-container">Cancel</button>
        </div>
      </form>`,
  );

/* As on the web app: new documents first, then a way to open a file, then the
   recent documents. */
const startPanel = () =>
  panel(
    '',
    'Start',
    `
      <div class="mt-10 flex flex-col gap-10">
        <ul
          data-viewer-kept
          hidden
          class="divide-y divide-outline-variant rounded-2xl border border-outline-variant bg-surface-container/50"
        ></ul>
        <section aria-label="New">
          <h2 class="mb-4 text-sm font-medium text-on-surface-variant">New</h2>
          <div class="grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
            ${BLANKS.map(tile).join('')}
          </div>
        </section>

        <section aria-label="Open">
          <h2 class="mb-4 text-sm font-medium text-on-surface-variant">Open</h2>
          <div class="flex flex-col items-start gap-4 rounded-2xl border border-outline-variant bg-surface-container/50 p-5 sm:flex-row sm:items-center">
            <button data-viewer-pick type="button" class="flex shrink-0 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary transition-opacity hover:opacity-90">${icon('folder', 'h-4 w-4')}Open a file…</button>
            <p class="text-sm leading-relaxed text-on-surface-variant">ODT, ODS, ODP, DOCX, XLSX, PPTX, PDF and more. The file stays on this computer.</p>
          </div>
        </section>

        <section data-viewer-recents hidden aria-label="Recent">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="text-sm font-medium text-on-surface-variant">Recent</h2>
            <button data-viewer-recents-clear type="button" class="rounded-full px-2 py-0.5 text-xs text-on-surface-variant transition-colors hover:bg-surface-container">Clear</button>
          </div>
          <ul data-viewer-recents-list class="divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant"></ul>
        </section>
      </div>`,
  );

/* The sheets of a workbook under the document, one shown at a time. While the
   pen is down the row also takes a new sheet, and the arrow opens the menu that
   moves or deletes the sheet shown, as a right click on a tab does. */
function sheets() {
  const row =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-container disabled:opacity-40 disabled:hover:bg-transparent';
  return `
<div
  data-viewer-sheets
  hidden
  class="flex shrink-0 items-center gap-1 border-t border-outline-variant bg-surface-container px-3 py-1 sm:px-4"
>
  <div data-viewer-sheet-list role="tablist" aria-label="Sheets" class="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"></div>
  <button
    data-viewer-sheet-more
    hidden
    type="button"
    title="Sheet options"
    aria-label="Sheet options"
    aria-haspopup="menu"
    aria-expanded="false"
    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface"
  >
    ${icon('chevron', 'h-3.5 w-3.5 rotate-180')}
  </button>
  <button
    data-viewer-sheet-new
    hidden
    type="button"
    title="New sheet"
    aria-label="New sheet"
    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface"
  >
    ${icon('plus', 'h-4 w-4')}
  </button>
</div>
<div
  data-viewer-sheet-menu
  hidden
  role="menu"
  aria-label="Sheet options"
  class="fixed z-50 w-52 rounded-xl border border-outline-variant bg-surface p-1.5 text-on-surface shadow-lg"
>
  <button data-viewer-sheet-move="-1" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4 rotate-90')}Move sheet left
  </button>
  <button data-viewer-sheet-move="1" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4 -rotate-90')}Move sheet right
  </button>
  <button data-viewer-sheet-delete role="menuitem" type="button" class="${row}">
    ${icon('sheetDelete', 'h-4 w-4')}Delete sheet
  </button>
</div>`;
}

/* The pages of a pdf, the slides of a presentation or the sheets of a workbook,
   beside the document, or over it in a narrow window. The viewer sets the title
   and picks the entries of the menu; see `overview.ts`. */
function overview() {
  return `
  <aside
    data-viewer-overview
    hidden
    class="fixed inset-0 z-40 flex select-none flex-col bg-surface-container text-on-surface in-data-beside:static in-data-beside:z-auto in-data-beside:w-52 in-data-beside:shrink-0 in-data-beside:border-r in-data-beside:border-outline-variant"
  >
    <div class="flex shrink-0 items-center gap-2 px-4 py-2.5 in-data-beside:px-3 in-data-beside:py-2">
      <h2 data-viewer-overview-title class="min-w-0 flex-1 truncate text-sm font-medium"></h2>
      <span data-viewer-overview-history hidden class="flex items-center gap-1 in-data-beside:hidden">
        <button data-viewer-undo type="button" disabled title="Undo" aria-label="Undo" class="${round}">
          ${icon('undo', 'h-4 w-4')}
        </button>
        <button data-viewer-redo type="button" disabled title="Redo" aria-label="Redo" class="${round}">
          ${icon('redo', 'h-4 w-4')}
        </button>
      </span>
      <button data-viewer-overview-close type="button" title="Close" aria-label="Close" class="${round}">
        ${icon('close', 'h-4 w-4')}
      </button>
    </div>
    <ol
      data-viewer-overview-list
      class="relative grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2 overflow-y-auto px-3 pb-4 in-data-beside:grid-cols-1 in-data-beside:px-2"
    >
    </ol>
  </aside>`;
}

function overviewMenu() {
  const row =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-container disabled:opacity-40 disabled:hover:bg-transparent';
  return `
<div
  data-viewer-overview-menu
  hidden
  role="menu"
  class="fixed z-50 w-52 rounded-xl border border-outline-variant bg-surface p-1.5 text-on-surface shadow-lg"
>
  <button data-viewer-part="turn" role="menuitem" type="button" class="${row}">
    ${icon('pageRotate', 'h-4 w-4')}<span></span>
  </button>
  <button data-viewer-part="new" role="menuitem" type="button" class="${row}">
    ${icon('pageAdd', 'h-4 w-4')}<span></span>
  </button>
  <button data-viewer-part="up" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4 rotate-180')}<span></span>
  </button>
  <button data-viewer-part="down" role="menuitem" type="button" class="${row}">
    ${icon('chevron', 'h-4 w-4')}<span></span>
  </button>
  <button data-viewer-part="delete" role="menuitem" type="button" class="${row}">
    ${icon('pageDelete', 'h-4 w-4')}<span></span>
  </button>
</div>`;
}

/* A pane: the start screen, or a document. Its parts are cells of the grid of
   the window (see `styles.css`). */
/** The start screen. */
export function startMarkup() {
  return `
<div data-pane-head><div class="${barClass}">${home()}</div></div>
<div data-pane-main class="min-h-0 min-w-0">${startPanel()}</div>`;
}

/** A document. */
export function paneMarkup() {
  return `
<div data-pane-head>${bar()}</div>
<div data-pane-main class="min-h-0 min-w-0">
  ${openingPanel()}
  <div data-viewer-result hidden class="flex h-full">
    ${overview()}
    <div data-viewer-frame-host class="h-full min-w-0 flex-1 bg-surface-container"></div>
  </div>
  ${overviewMenu()}
</div>
<div data-pane-foot class="min-w-0">${sheets()}</div>`;
}

/* The start screen fills the type, the name and the folder as text, never as markup. */
export function recentItem() {
  return `
<li class="group flex items-center bg-surface transition-colors hover:bg-surface-container">
  <button data-viewer-recent-open type="button" class="flex min-w-0 flex-1 items-center gap-4 px-4 py-3 text-left">
    <span data-viewer-recent-badge class="flex h-10 w-8 shrink-0 items-center justify-center rounded-md border border-current/40 bg-current/10 text-[9px] font-bold uppercase tracking-wide"></span>
    <span class="min-w-0 flex-1">
      <span data-viewer-recent-name class="block truncate text-sm font-medium"></span>
      <span data-viewer-recent-path class="block truncate text-xs text-on-surface-variant"></span>
    </span>
  </button>
  <button data-viewer-recent-forget type="button" title="Remove from the list" aria-label="Remove from the list" class="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-on-surface-variant opacity-0 transition hover:bg-surface group-hover:opacity-100 focus-visible:opacity-100">${icon('close', 'h-4 w-4')}</button>
</li>`;
}
