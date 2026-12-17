/*
  The markup of the window, ported from the viewer of the website
  (`src/components/viewer/Chrome.astro`, `AppHome.astro` and `pages/web.astro`).
  The viewer finds every control by its `data-viewer-*` attribute.

  The start screen is the web app's one, without samples: its recent
  documents come from the desktop's own list. A document can have one tab for
  each sheet.

  The strip is the apps' one: the two colours, bold, italic and underline, then
  the groups - the rest of the text tools; the lists; what goes in at the
  caret; the table; the slide; the pages of a pdf - with a thin line before
  each. Where the row does not fit it never wraps: groups close, one at a time,
  into a button that swaps the row for that group. `data-viewer-in` names a
  tool's group, `data-viewer-wide` names the group whose line it is, and
  `data-viewer-key` the format keys a tool needs.
*/
import { icon, logo, type IconName } from './icons';

const chevron =
  'relative -ml-0.5 flex h-7 w-4 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface';
const divider = 'mx-1.5 h-5 w-px shrink-0 bg-outline-variant';
/* The corner mark of a group button. */
const corner =
  'absolute bottom-1 right-1 h-1.5 w-1.5 bg-current opacity-60 [clip-path:polygon(100%_0,100%_100%,0_100%)]';
const round =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline transition-colors hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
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

/* The page edits of a pdf, in the names `odr.annotation` takes. */
const pdfPages: { call: string; step: number; label: string; icon: IconName; turn: string }[] = [
  { call: 'rotatePage', step: 0, label: 'Turn this page', icon: 'pageRotate', turn: '' },
  { call: 'movePage', step: -1, label: 'Move this page up', icon: 'chevron', turn: 'rotate-180' },
  { call: 'movePage', step: 1, label: 'Move this page down', icon: 'chevron', turn: '' },
  { call: 'insertPage', step: 0, label: 'Blank page after this one', icon: 'pageAdd', turn: '' },
  { call: 'removePage', step: 0, label: 'Delete this page', icon: 'pageDelete', turn: '' },
];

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

/* The marks of a pdf, in the names of the annotator, with their first colour. */
const marks: { tool: string; label: string; icon: IconName; color: string }[] = [
  { tool: 'highlight', label: 'Highlight', icon: 'highlighter', color: '#ffe633' },
  { tool: 'underline', label: 'Underline', icon: 'underline', color: '#e53935' },
  { tool: 'strikeOut', label: 'Strike out', icon: 'strike', color: '#e53935' },
  { tool: 'squiggly', label: 'Squiggly underline', icon: 'squiggle', color: '#e53935' },
  { tool: 'ink', label: 'Draw', icon: 'scribble', color: '#1e88e5' },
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
  if (/^(odg|otg|fodg|pdf|txt|md|markdown)$/.test(ext)) return ink.draw;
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

function bar() {
  return `
<div class="flex shrink-0 items-center gap-3 border-b border-outline-variant bg-surface-container px-3 py-2">
  <div data-viewer-home class="flex h-7 shrink-0 items-center gap-2 font-semibold tracking-tight">
    ${logo('h-7 w-7')}
    <span class="hidden text-sm sm:inline">OpenDocument&nbsp;Reader</span>
  </div>
  <div data-viewer-open hidden class="flex min-w-0 flex-1 items-center gap-3">
    <span class="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-sheet"></span>
    <button data-viewer-up hidden type="button" class="${round}">${icon('chevron', 'h-4 w-4 rotate-90')}</button>
    <p data-viewer-filename class="min-w-0 flex-1 truncate text-sm font-medium"></p>

    <button data-viewer-find-open hidden type="button" title="Search this document" aria-label="Search this document" aria-expanded="false" class="${round}">${icon('search')}</button>

    <button data-viewer-present hidden type="button" title="Present from this slide" aria-label="Present from this slide" class="${round}">${icon('present')}</button>

    <!-- Larger text that wraps anew. Only a text document has it. Pressed
         while its popup is open. -->
    <button data-viewer-scale-open hidden type="button" title="Text size for reading" aria-label="Text size for reading" aria-expanded="false" aria-haspopup="dialog" class="${round} aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-on-primary">
      <span aria-hidden="true" class="text-xs font-semibold leading-none">A<span class="text-[0.6rem]">A</span></span>
    </button>

    <!-- One page at a time, turned sideways like a book: a pdf, or a text
         document. Pressed while it is on. Rendering again would drop an edit,
         so it is not there while the pen is down. -->
    <button data-viewer-paged hidden type="button" title="Page by page" aria-label="Page by page" aria-pressed="false" class="${round} aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary">${icon('book')}</button>

    <!-- The page shown and the way to the next, while one page shows at a
         time. In the document, the arrow keys, PageUp, PageDown, Home and End
         turn pages too, and on a touch screen a swipe sideways. -->
    <div data-viewer-page-turn hidden class="flex shrink-0 items-center gap-0.5">
      <button data-viewer-page-step="-1" type="button" title="Previous page" aria-label="Previous page" class="${round}">${icon('chevron', 'h-4 w-4 rotate-90')}</button>
      <span data-viewer-page-number class="min-w-[3.25rem] px-1 text-center text-xs font-medium tabular-nums"></span>
      <button data-viewer-page-step="1" type="button" title="Next page" aria-label="Next page" class="${round}">${icon('chevron', 'h-4 w-4 -rotate-90')}</button>
    </div>

    <!-- The magnifier tells this zoom of the page from the size of the text,
         which has letters. -->
    <div data-viewer-zoom hidden class="flex shrink-0 items-center gap-0.5">
      <button data-viewer-zoom-out type="button" aria-label="Zoom out" title="Zoom out" class="${round}">${icon('zoomOut')}</button>
      <button data-viewer-zoom-level type="button" title="Zoom: fit to window" class="min-w-[3.25rem] rounded-full px-1 py-1 text-xs font-medium tabular-nums transition-colors hover:bg-surface">100%</button>
      <button data-viewer-zoom-in type="button" aria-label="Zoom in" title="Zoom in" class="${round}">${icon('zoomIn')}</button>
    </div>

    <button data-viewer-pen hidden type="button" class="${round}">
      <span data-viewer-pen-edit class="flex">${icon('pencil')}</span>
      <span data-viewer-pen-mark hidden class="flex">${icon('highlighter')}</span>
    </button>
    <span data-viewer-history hidden class="flex shrink-0 items-center gap-0.5">
      <button data-viewer-undo type="button" disabled title="Undo" aria-label="Undo" class="${round}">${icon('undo')}</button>
      <button data-viewer-redo type="button" disabled title="Redo" aria-label="Redo" class="${round}">${icon('redo')}</button>
    </span>
    <button data-viewer-save hidden disabled type="button" title="Save" aria-label="Save" class="${round}">${icon('save')}</button>
    <button data-viewer-print type="button" title="Print" aria-label="Print" class="${round}">${icon('printer')}</button>
    <button data-viewer-reset type="button" aria-label="Close this document" title="Close this document" class="${round}">${icon('close')}</button>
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

<div data-viewer-tools hidden class="flex shrink-0 items-center overflow-x-auto border-b border-outline-variant bg-surface-container px-3 py-1.5">
  <button data-viewer-back hidden type="button" title="Back to all tools" aria-label="Back to all tools" class="${tool}">${icon('chevron', 'h-4 w-4 rotate-90')}</button>

  <div data-viewer-format hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-in="quick" data-viewer-key="highlight fill" class="flex items-center">
      <button data-viewer-highlight type="button" title="Highlight" aria-label="Highlight" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">${icon('highlighter', 'h-3.5 w-3.5')}<span data-viewer-highlight-bar class="mt-0.5 h-1 w-4 rounded-sm"></span></span>
      </button>
      <button data-viewer-fill type="button" title="Fill" aria-label="Fill" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">${icon('fill', 'h-3.5 w-3.5')}<span data-viewer-fill-bar class="mt-0.5 h-1 w-4 rounded-sm"></span></span>
      </button>
      <button data-viewer-palette-open="highlight" type="button" title="Highlight colors" aria-label="Highlight colors" aria-haspopup="dialog" class="${chevron}">${icon('chevron', 'h-3 w-3')}</button>
      <button data-viewer-palette-open="fill" type="button" title="Fill colors" aria-label="Fill colors" aria-haspopup="dialog" class="${chevron}">${icon('chevron', 'h-3 w-3')}</button>
      <input data-viewer-highlight-color type="color" value="#fff59d" tabindex="-1" aria-hidden="true" class="sr-only" />
      <input data-viewer-fill-color type="color" value="#c8e6c9" tabindex="-1" aria-hidden="true" class="sr-only" />
    </span>
    <span data-viewer-in="quick" data-viewer-key="color" class="flex items-center">
      <button data-viewer-text-color type="button" title="Text color" aria-label="Text color" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center text-sm font-semibold leading-none">A<span data-viewer-color-bar class="mt-0.5 h-1 w-4 rounded-sm ring-1 ring-outline-variant"></span></span>
      </button>
      <button data-viewer-palette-open="color" type="button" title="Text colors" aria-label="Text colors" aria-haspopup="dialog" class="${chevron}">${icon('chevron', 'h-3 w-3')}</button>
      <input data-viewer-color type="color" value="#191c1e" tabindex="-1" aria-hidden="true" class="sr-only" />
    </span>
    <span data-viewer-wide="text" data-viewer-key="color" class="${divider}"></span>
    <button data-viewer-in="quick" data-viewer-style="bold" type="button" title="Bold" aria-pressed="false" class="${tool}"><span class="font-bold">B</span></button>
    <button data-viewer-in="quick" data-viewer-style="italic" type="button" title="Italic" aria-pressed="false" class="${tool}"><span class="italic">I</span></button>
    <button data-viewer-in="quick" data-viewer-style="underline" data-viewer-key="underline" type="button" title="Underline" aria-pressed="false" class="${tool}"><span class="underline">U</span></button>
    <button data-viewer-group="text" hidden type="button" title="More text tools" aria-label="More text tools" class="${tool} relative">
      <span aria-hidden="true">Aa</span>
      <span aria-hidden="true" class="${corner}"></span>
    </button>
    <button data-viewer-in="text" data-viewer-style="strikethrough" type="button" title="Strikethrough" aria-pressed="false" class="${tool}"><span class="line-through">S</span></button>
    <button data-viewer-in="text" data-viewer-style="superscript" data-viewer-key="position" type="button" title="Superscript" aria-label="Superscript" aria-pressed="false" class="${tool}"><span aria-hidden="true">x<sup class="text-[0.6rem]">2</sup></span></button>
    <button data-viewer-in="text" data-viewer-style="subscript" data-viewer-key="position" type="button" title="Subscript" aria-label="Subscript" aria-pressed="false" class="${tool}"><span aria-hidden="true">x<sub class="text-[0.6rem]">2</sub></span></button>
    <span data-viewer-wide="text" data-viewer-key="size" class="${divider}"></span>
    <select data-viewer-font data-viewer-in="text" data-viewer-key="font" title="Font" aria-label="Font" class="${select} w-28">
      <option value="">&ndash;</option>
      ${fonts.map((f) => `<option value="${f}">${f}</option>`).join('')}
    </select>
    <span data-viewer-in="text" data-viewer-key="size" class="ml-1 flex items-center">
      <button data-viewer-wide="text" data-viewer-size-step="-1" disabled type="button" title="Smaller font size" aria-label="Smaller font size" class="${tool}">&minus;</button>
      <select data-viewer-size title="Font size" aria-label="Font size" class="${select} tabular-nums">
        <option value="">&ndash;</option>
        ${sizes.map((s) => `<option value="${s}pt" aria-label="${s} pt">${s}</option>`).join('')}
      </select>
      <button data-viewer-wide="text" data-viewer-size-step="1" disabled type="button" title="Larger font size" aria-label="Larger font size" class="${tool}">+</button>
    </span>
    <span data-viewer-in="text" data-viewer-key="align" class="ml-1 flex items-center gap-0.5">
      ${aligns
        .map(
          (a) =>
            `<button data-viewer-align="${a.align}" type="button" title="${a.label}" aria-label="${a.label}" aria-pressed="false" class="${tool}">${icon(a.icon, 'h-3.5 w-3.5')}</button>`,
        )
        .join('')}
    </span>
  </div>

  <!-- The lists. The viewer fills the select with the marks of the kind of
       list the selection is in. -->
  <button data-viewer-group="list" hidden type="button" title="Lists" aria-label="Lists" class="${tool} relative">${icon('listBullet')}<span aria-hidden="true" class="${corner}"></span></button>
  <div data-viewer-lists data-viewer-in="list" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="list" class="${divider}"></span>
    <button data-viewer-style="unorderedList" type="button" title="Bulleted list" aria-label="Bulleted list" aria-pressed="false" class="${tool}">${icon('listBullet')}</button>
    <button data-viewer-style="orderedList" type="button" title="Numbered list" aria-label="Numbered list" aria-pressed="false" class="${tool}">${icon('listNumber')}</button>
    <button data-viewer-level="-1" disabled type="button" title="A level up (Shift+Tab)" aria-label="A level up" class="${tool}">${icon('outdent')}</button>
    <button data-viewer-level="1" disabled type="button" title="A level down (Tab)" aria-label="A level down" class="${tool}">${icon('indent')}</button>
    <select data-viewer-label data-viewer-key="listLabel" data-labels='${JSON.stringify(labels)}' disabled title="Numbers or bullets" aria-label="Numbers or bullets" class="${select} w-20"></select>
    <button data-viewer-restart data-viewer-key="listStart" disabled type="button" title="Start the numbering at 1 here" aria-label="Start the numbering at 1 here" aria-pressed="false" class="${tool}">${icon('listRestart')}</button>
  </div>

  <!-- What goes in at the caret. The viewer hides what the file cannot hold. -->
  <button data-viewer-group="insert" hidden type="button" title="Insert" aria-label="Insert" class="${tool} relative">${icon('plus')}<span aria-hidden="true" class="${corner}"></span></button>
  <div data-viewer-inserts data-viewer-in="insert" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="insert" class="${divider}"></span>
    <button data-viewer-insert="picture" type="button" title="Insert a picture" aria-label="Insert a picture" class="${tool}">${icon('image')}</button>
    <button data-viewer-insert="table" type="button" title="Insert a table" aria-label="Insert a table" class="${tool}">${icon('tableAdd')}</button>
    <button data-viewer-insert="comment" type="button" title="Comment here" aria-label="Comment here" class="${tool}">${icon('comment')}</button>
    <input data-viewer-image type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp" class="hidden" tabindex="-1" aria-hidden="true" />
  </div>

  <button data-viewer-group="table" hidden type="button" title="Table" aria-label="Table" class="${tool} relative">${icon('table')}<span aria-hidden="true" class="${corner}"></span></button>
  <button data-viewer-group="slide" hidden type="button" title="Slide" aria-label="Slide" class="${tool} relative">${icon('slide')}<span aria-hidden="true" class="${corner}"></span></button>

  <!-- Rows and columns. In a sheet as many as the selection spans; in a text,
     those of the caret's cell, so the buttons wait for a caret in a table. -->
  <div data-viewer-structure data-viewer-in="table" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="table" class="${divider}"></span>
    ${structure
      .map(
        (s) =>
          `<button data-viewer-structure-call="${s.call}" data-viewer-structure-where="${s.where}" type="button" title="${s.label}" aria-label="${s.label}" class="${tool}">${icon(s.icon)}</button>`,
      )
      .join('')}
    <button data-viewer-structure-call="removeTable" type="button" title="Delete this table" aria-label="Delete this table" class="${tool}">${icon('tableDelete')}</button>
  </div>

  <!-- A presentation: a new slide from the layout beside it, a text box, and
       the slide moved or removed. A drawing has only the text box. -->
  <div data-viewer-slides data-viewer-in="slide" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="slide" class="${divider}"></span>
    <span data-viewer-slide-only class="flex items-center gap-0.5">
      <button data-viewer-slide-call="insertSlide" type="button" title="New slide after this one" aria-label="New slide after this one" class="${tool}">${icon('slideAdd')}</button>
      <select data-viewer-layout title="Layout of a new slide" aria-label="Layout of a new slide" class="mr-1 h-6 max-w-[9rem] cursor-pointer rounded-md border border-transparent bg-transparent py-0 pl-1.5 pr-1 text-xs text-on-surface-variant transition-colors hover:bg-surface"></select>
    </span>
    <button data-viewer-slide-call="insertTextBox" type="button" title="New text box on this page" aria-label="New text box on this page" class="${tool}">${icon('textBox')}</button>
    <span data-viewer-slide-only class="flex items-center gap-0.5">
      <button data-viewer-slide-call="moveSlide" data-viewer-slide-step="-1" type="button" title="Move this slide up" aria-label="Move this slide up" class="${tool}">${icon('chevron', 'h-4 w-4 rotate-180')}</button>
      <button data-viewer-slide-call="moveSlide" data-viewer-slide-step="1" type="button" title="Move this slide down" aria-label="Move this slide down" class="${tool}">${icon('chevron')}</button>
      <button data-viewer-slide-call="removeSlide" type="button" title="Delete this slide" aria-label="Delete this slide" class="${tool}">${icon('slideDelete')}</button>
    </span>
  </div>

  <div data-viewer-mark data-viewer-in="quick" hidden class="flex shrink-0 items-center gap-x-1">
    ${marks
      .map(
        (m) => `<span class="flex items-center">
      <button data-viewer-tool="${m.tool}" type="button" title="${m.label}" aria-label="${m.label}" aria-pressed="false" class="${tool}">
        <span aria-hidden="true" class="flex flex-col items-center">${icon(m.icon, 'h-3.5 w-3.5')}<span data-viewer-tool-bar="${m.tool}" class="mt-0.5 h-1 w-4 rounded-sm"></span></span>
      </button>
      <label title="${m.label} color" class="${chevron}">
        <span class="sr-only">${m.label} color</span>${icon('chevron', 'h-3 w-3')}
        <input data-viewer-tool-color="${m.tool}" type="color" value="${m.color}" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </span>`,
      )
      .join('')}
    <!-- A signature drawn once and placed with a tap. It is ink on the page,
         not a certificate. The arrow, a long press or a right click draws a
         new one. -->
    <span class="flex items-center">
      <button data-viewer-tool="stamp" type="button" title="Signature" aria-label="Signature" aria-pressed="false" class="${tool}">${icon('signature')}</button>
      <button data-viewer-sign-open type="button" title="Draw a new signature" aria-label="Draw a new signature" aria-haspopup="dialog" class="${chevron}">${icon('chevron', 'h-3 w-3')}</button>
    </span>
  </div>

  <!-- The page shown of a pdf. Each button is one undo step. -->
  <button data-viewer-group="page" hidden type="button" title="Pages" aria-label="Pages" class="${tool} relative">${icon('page')}<span aria-hidden="true" class="${corner}"></span></button>
  <div data-viewer-pdf-pages data-viewer-in="page" hidden class="flex shrink-0 items-center gap-0.5">
    <span data-viewer-wide="page" class="${divider}"></span>
    ${pdfPages
      .map(
        (p) =>
          `<button data-viewer-pdf-page="${p.call}" data-viewer-pdf-step="${p.step}" type="button" title="${p.label}" aria-label="${p.label}" class="${tool}">${icon(p.icon, `h-4 w-4 ${p.turn}`)}</button>`,
      )
      .join('')}
  </div>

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
  <div class="flex items-center gap-1">
    <p class="flex-1 text-sm font-medium">Text size</p>
    <button data-viewer-scale-step="-1" type="button" title="Smaller text" aria-label="Smaller text" class="${round}"><span aria-hidden="true" class="text-[0.65rem] font-semibold leading-none">A</span></button>
    <button data-viewer-scale-level type="button" title="Text size: reset to 100%" class="min-w-[3.25rem] rounded-full px-1 py-1 text-xs font-medium tabular-nums transition-colors hover:bg-surface-container">100%</button>
    <button data-viewer-scale-step="1" type="button" title="Larger text" aria-label="Larger text" class="${round}"><span aria-hidden="true" class="text-base font-semibold leading-none">A</span></button>
  </div>
  <p class="mt-2 text-xs text-on-surface-variant">For reading. The file keeps its own.</p>
</div>

<div data-viewer-palette hidden role="dialog" aria-label="Colors" class="fixed z-50 w-[17.5rem] rounded-xl border border-outline-variant bg-surface p-3 shadow-lg"></div>

<p data-viewer-alert hidden class="shrink-0 border-b border-outline-variant px-4 py-2 text-xs leading-relaxed"></p>
<p data-viewer-stale hidden class="shrink-0 border-b border-outline-variant bg-surface-variant/40 px-4 py-2 text-xs leading-relaxed text-on-surface-variant"></p>
<p data-viewer-cut hidden class="shrink-0 border-b border-outline-variant bg-surface-variant/40 px-4 py-2 text-xs leading-relaxed text-on-surface-variant"></p>`;
}

/*
  The start screen, as on the web app: new documents first, then a way to
  open a file, then the recent documents. The whole window takes a drop; the
  border of the zone is transparent until a file is dragged over it.
*/
function panel() {
  return `
<div data-viewer-panel class="h-full">
  <div data-viewer-zone class="h-full overflow-y-auto border-2 border-transparent transition-colors">
    <div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <div class="flex items-center">
        <div data-viewer-spinner hidden class="mr-4 h-8 w-8 shrink-0 animate-spin rounded-full border-[3px] border-outline-variant border-t-primary"></div>
        <!-- The idle state has no icon; the lock shows for an encrypted document. -->
        <div data-viewer-idle-icon class="shrink-0">
          <span data-viewer-icon-upload class="hidden"></span>
          <span data-viewer-icon-lock hidden class="mr-4 flex h-10 w-10 items-center justify-center rounded-full bg-primary-container text-on-primary-container">${icon('lock', 'h-5 w-5')}</span>
        </div>
        <div class="min-w-0">
          <h1 data-viewer-status class="text-2xl font-semibold tracking-tight">Start</h1>
          <p data-viewer-hint class="mt-1 text-sm text-on-surface-variant"></p>
        </div>
      </div>

      <form data-viewer-password hidden class="mt-6 flex w-full max-w-sm flex-col gap-3">
        <label class="sr-only" for="viewer-password">Password</label>
        <input data-viewer-password-input id="viewer-password" type="password" autocomplete="off" spellcheck="false" placeholder="Password" class="w-full rounded-full border border-outline-variant bg-surface px-4 py-2.5 text-sm outline-none focus:border-primary" />
        <div class="flex items-center gap-3">
          <button type="submit" class="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary transition-opacity hover:opacity-90">Open</button>
          <button data-viewer-password-cancel type="button" class="rounded-full border border-outline-variant px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-container">Cancel</button>
        </div>
      </form>

      <div data-viewer-actions class="mt-10 flex flex-col gap-10">
        <section aria-labelledby="home-new">
          <h2 id="home-new" class="mb-4 text-sm font-medium text-on-surface-variant">New</h2>
          <div class="grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
            ${BLANKS.map(tile).join('')}
          </div>
        </section>

        <section aria-labelledby="home-open">
          <h2 id="home-open" class="mb-4 text-sm font-medium text-on-surface-variant">Open</h2>
          <div class="flex flex-col items-start gap-4 rounded-2xl border border-outline-variant bg-surface-container/50 p-5 sm:flex-row sm:items-center">
            <button data-viewer-pick type="button" class="flex shrink-0 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary transition-opacity hover:opacity-90">${icon('folder', 'h-4 w-4')}Open a file…</button>
            <p class="text-sm leading-relaxed text-on-surface-variant">ODT, ODS, ODP, DOCX, XLSX, PPTX, PDF and more. The file stays on this computer.</p>
          </div>
        </section>

        <section data-viewer-recents hidden aria-labelledby="home-recent">
          <div class="mb-4 flex items-center justify-between">
            <h2 id="home-recent" class="text-sm font-medium text-on-surface-variant">Recent</h2>
            <button data-viewer-recents-clear type="button" class="rounded-full px-2 py-0.5 text-xs text-on-surface-variant transition-colors hover:bg-surface-container">Clear</button>
          </div>
          <ul data-viewer-recents-list class="divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant"></ul>
        </section>
      </div>
    </div>
  </div>
</div>`;
}

export function windowMarkup() {
  return `
${bar()}
<main class="min-h-0 flex-1">
  ${panel()}
  <div data-viewer-result hidden class="flex h-full flex-col">
    <div data-viewer-frame-host class="min-h-0 w-full flex-1 bg-surface-container"></div>
    <nav data-viewer-tabs hidden aria-label="Sheets" class="flex shrink-0 gap-0.5 overflow-x-auto border-t border-outline-variant bg-surface-container px-2 py-1"></nav>
  </div>
</main>`;
}

/* The viewer fills the type, the name and the folder as text, never as markup. */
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

export function tabButton() {
  return `<button type="button" class="shrink-0 rounded-md px-3 py-1 text-xs transition-colors hover:bg-surface aria-selected:bg-surface aria-selected:font-medium aria-selected:text-primary" role="tab" aria-selected="false"></button>`;
}
