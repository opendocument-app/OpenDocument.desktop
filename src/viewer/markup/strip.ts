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
import { named, openedLook, pressedLook, undoAndRedo, type ButtonOf } from './common';

const divider = 'mx-0.5 sm:mx-1.5 h-5 w-px shrink-0 bg-outline-variant';
const tool = `flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-transparent px-1.5 text-sm leading-none transition-colors hover:bg-surface ${pressedLook} disabled:opacity-40`;
const select =
  'h-6 cursor-pointer rounded-md border border-transparent bg-transparent py-0 pl-1.5 pr-1 text-xs text-on-surface-variant transition-colors hover:bg-surface disabled:opacity-40';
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
const highlighter: Mark = { tool: 'highlight', label: 'Highlight', icon: 'highlighter', color: '#ffe633' };
const lines: Mark[] = [
  { tool: 'underline', label: 'Underline', icon: 'underline', color: '#e53935' },
  { tool: 'strikeOut', label: 'Strike out', icon: 'strike', color: '#e53935' },
  { tool: 'squiggly', label: 'Squiggly underline', icon: 'squiggle', color: '#e53935' },
];
const ink: Mark = { tool: 'ink', label: 'Draw', icon: 'scribble', color: '#1e88e5' };

const button: ButtonOf = (attributes, label, face) =>
  `<button ${attributes} type="button" ${named(label)} class="${tool}">${face}</button>`;
/* One that stays pressed. */
const toggle: ButtonOf = (attributes, label, face) => button(`${attributes} aria-pressed="false"`, label, face);

/* A letter as the style it stands for. */
const letter = (text: string, look: string) => `<span class="${look}">${text}</span>`;
const bar = (name: string, more = '') => `<span data-viewer-${name} class="mt-0.5 h-1 w-4 rounded-sm${more}"></span>`;
/* An icon over a bar in the colour of the tool. */
const inked = (name: IconName, barName: string) =>
  `<span aria-hidden="true" class="flex flex-col items-center">${icon(name, 'h-3.5 w-3.5')}${bar(barName)}</span>`;

/* The arrow beside a tool, and the browser's picker, which only the palette opens. */
const arrow = (attributes: string, label: string) =>
  `<button ${attributes} type="button" ${named(label)} aria-haspopup="dialog" class="${chevron}">${icon('chevron', 'h-3 w-3')}</button>`;
const paletteArrow = (name: string, label: string) => arrow(`data-viewer-palette-open="${name}"`, label);
const picker = (attribute: string, color: string) =>
  `<input data-viewer-${attribute} type="color" value="${color}" tabindex="-1" aria-hidden="true" class="sr-only" />`;

/* The button that a group closes into, the line before the group, and its tools. */
const groupButton = (group: string, label: string, face: string) =>
  `<button data-viewer-group="${group}" hidden type="button" ${named(label)} class="${tool} relative">${face}<span aria-hidden="true" class="${corner}"></span></button>`;
const line = (group: string) => `<span data-viewer-wide="${group}" class="${divider}"></span>`;
const tools = (attributes: string, content: string) =>
  `<div ${attributes} hidden class="flex shrink-0 items-center gap-0.5">${content}</div>`;

/* Colours, styles, font, size and alignment. */
const textTools = () =>
  tools('data-viewer-format', `
    <span data-viewer-in="quick" data-viewer-key="highlight fill" class="flex items-center">
      ${toggle('data-viewer-highlight', 'Highlight', inked('highlighter', 'highlight-bar'))}
      ${toggle('data-viewer-fill', 'Fill', inked('fill', 'fill-bar'))}
      ${paletteArrow('highlight', 'Highlight colors')}
      ${paletteArrow('fill', 'Fill colors')}
      ${picker('highlight-color', '#fff59d')}
      ${picker('fill-color', '#c8e6c9')}
    </span>
    <span data-viewer-in="quick" data-viewer-key="color" class="flex items-center">
      ${button('data-viewer-text-color', 'Text color', `<span aria-hidden="true" class="flex flex-col items-center text-sm font-semibold leading-none">A${bar('color-bar', ' ring-1 ring-outline-variant')}</span>`)}
      ${paletteArrow('color', 'Text colors')}
      ${picker('color', '#191c1e')}
    </span>
    ${toggle('data-viewer-in="quick" data-viewer-style="bold"', 'Bold', letter('B', 'font-bold'))}
    ${toggle('data-viewer-in="quick" data-viewer-style="italic"', 'Italic', letter('I', 'italic'))}
    ${toggle('data-viewer-in="quick" data-viewer-style="underline" data-viewer-key="underline"', 'Underline', letter('U', 'underline'))}
    ${groupButton('text', 'More text tools', '<span aria-hidden="true">Aa</span>')}
    ${line('text')}
    ${toggle('data-viewer-in="text" data-viewer-style="strikethrough"', 'Strikethrough', letter('S', 'line-through'))}
    ${toggle('data-viewer-in="text" data-viewer-style="superscript" data-viewer-key="position"', 'Superscript', '<span aria-hidden="true">x<sup class="text-[0.6rem]">2</sup></span>')}
    ${toggle('data-viewer-in="text" data-viewer-style="subscript" data-viewer-key="position"', 'Subscript', '<span aria-hidden="true">x<sub class="text-[0.6rem]">2</sub></span>')}
    <select data-viewer-font data-viewer-in="text" data-viewer-key="font" ${named('Font')} class="${select} w-28">
      <option value="">&ndash;</option>
      ${fonts.map((f) => `<option value="${f}">${f}</option>`).join('')}
    </select>
    <span data-viewer-in="text" data-viewer-key="size" class="ml-1 flex items-center">
      ${button('data-viewer-wide="text" data-viewer-size-step="-1" disabled', 'Smaller text', '&minus;')}
      <select data-viewer-size ${named('Text size')} class="${select} tabular-nums">
        <option value="">&ndash;</option>
        ${sizes.map((s) => `<option value="${s}pt" aria-label="${s} pt">${s}</option>`).join('')}
      </select>
      ${button('data-viewer-wide="text" data-viewer-size-step="1" disabled', 'Larger text', '+')}
    </span>
    <span data-viewer-in="text" data-viewer-key="align" class="ml-1 flex items-center gap-0.5">
      ${aligns.map((a) => toggle(`data-viewer-align="${a.align}"`, a.label, icon(a.icon, 'h-3.5 w-3.5'))).join('')}
    </span>`);

const listTools = () =>
  groupButton('list', 'Lists and indents', icon('listBullet')) +
  tools('data-viewer-lists data-viewer-in="list"', `
    ${line('list')}
    ${toggle('data-viewer-style="unorderedList" data-viewer-key="list"', 'Bulleted list', icon('listBullet'))}
    ${toggle('data-viewer-style="orderedList" data-viewer-key="list"', 'Numbered list', icon('listNumber'))}
    ${button('data-viewer-indent="-1"', 'Less indent', icon('outdent'))}
    ${button('data-viewer-indent="1"', 'More indent', icon('indent'))}
    <select data-viewer-label data-viewer-key="listLabel" data-labels='${JSON.stringify(labels)}' disabled ${named('Numbers or bullets')} class="${select} w-20"></select>
    ${toggle('data-viewer-restart data-viewer-key="listStart" disabled', 'Restart numbering', icon('listRestart'))}`);

const tableTools = () =>
  groupButton('table', 'Table', icon('table')) +
  tools('data-viewer-structure data-viewer-in="table"', `
    ${line('table')}
    ${structure.map((s) => button(`data-viewer-structure-call="${s.call}" data-viewer-structure-where="${s.where}"`, s.label, icon(s.icon))).join('')}
    ${button('data-viewer-structure-call="removeTable"', 'Delete table', icon('tableDelete'))}`);

const slideTools = () =>
  groupButton('slide', 'Slides', icon('slide')) +
  tools('data-viewer-slides data-viewer-in="slide"', `
    ${line('slide')}
    <span data-viewer-slide-only class="flex items-center gap-0.5">
      ${button('data-viewer-slide-call="insertSlide"', 'New slide', icon('slideAdd'))}
      <select data-viewer-layout ${named('Layout of a new slide')} class="${select} mr-1 max-w-[9rem]"></select>
    </span>
    ${button('data-viewer-slide-call="insertTextBox"', 'Text box', icon('textBox'))}
    <span data-viewer-slide-only class="flex items-center gap-0.5">
      ${button('data-viewer-slide-call="moveSlide" data-viewer-slide-step="-1"', 'Move slide up', icon('chevron', 'h-4 w-4 rotate-180'))}
      ${button('data-viewer-slide-call="moveSlide" data-viewer-slide-step="1"', 'Move slide down', icon('chevron'))}
      ${button('data-viewer-slide-call="removeSlide"', 'Delete slide', icon('slideDelete'))}
    </span>`);

/* What goes in at the caret. */
const insertTools = () =>
  groupButton('insert', 'Insert', icon('plus')) +
  tools('data-viewer-inserts data-viewer-in="insert"', `
    ${line('insert')}
    ${button('data-viewer-insert="picture"', 'Picture', icon('image'))}
    ${button('data-viewer-insert="table"', 'Table', icon('tableAdd'))}
    ${button('data-viewer-insert="comment"', 'Comment', icon('comment'))}
    <input data-viewer-image type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp" class="hidden" tabindex="-1" aria-hidden="true" />`);

const drawTools = () =>
  groupButton('draw', 'Draw', icon('scribble')) +
  tools('data-viewer-drawing data-viewer-in="insert"', `
    ${line('draw')}
    <span class="flex items-center">
      ${toggle('data-viewer-draw="pen"', 'Draw', inked('scribble', 'pen-bar'))}
      ${paletteArrow('pen', 'Pen colors')}
      ${picker('pen-color', '#1e88e5')}
    </span>
    ${toggle('data-viewer-draw="eraser"', 'Eraser', icon('eraser'))}`);

/* A tool of a pdf with a colour. */
const mark = (m: Mark, colors = `${m.label} color`) => `
    <span class="flex items-center">
      ${toggle(`data-viewer-tool="${m.tool}"`, m.label, inked(m.icon, `tool-bar="${m.tool}"`))}
      ${paletteArrow(m.tool, colors)}
      ${picker(`tool-color="${m.tool}"`, m.color)}
    </span>`;

/* The marks of a pdf. */
const markTools = () =>
  tools('data-viewer-mark data-viewer-in="quick"', mark(highlighter)) +
  groupButton('lines', 'Underline and strike out', icon('lines')) +
  tools('data-viewer-mark data-viewer-in="lines"', line('lines') + lines.map((m) => mark(m)).join('')) +
  tools('data-viewer-mark data-viewer-in="quick"', `
    ${line('lines')}
    ${mark(ink, 'Pen colors')}
    ${toggle('data-viewer-tool="eraser"', 'Eraser', icon('eraser'))}
    <span class="flex items-center">
      ${toggle('data-viewer-tool="stamp"', 'Signature', icon('signature'))}
      ${arrow('data-viewer-sign-open', 'Draw a new signature')}
    </span>`);

const overviewTools = () =>
  tools('data-viewer-overview-strip data-viewer-in="quick"', `
    <span data-viewer-overview-line class="${divider} max-sm:hidden"></span>
    <button data-viewer-overview-open type="button" aria-expanded="false" class="${tool} ${openedLook}">${icon('pages')}</button>`);

export const strip = () => `
<div
  data-viewer-strip
  hidden
  class="flex shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container px-3 py-1.5 sm:px-4"
>
  <div data-viewer-tools role="toolbar" aria-label="Edit tools" class="flex min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]">
    ${button('data-viewer-back hidden', 'Back to all tools', icon('chevron', 'h-4 w-4 rotate-90'))}
    ${textTools()}
    ${listTools()}
    ${tableTools()}
    ${slideTools()}
    ${insertTools()}
    ${drawTools()}
    ${markTools()}
    ${overviewTools()}
  </div>
  <span class="hidden shrink-0 items-center gap-0.5 sm:flex">${undoAndRedo(button)}</span>
</div>`;
