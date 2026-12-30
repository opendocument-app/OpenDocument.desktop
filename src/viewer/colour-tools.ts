/*
  The colour tools of the edit strip, and the palette under their arrows.

  A press puts the colour of the tool's bar on the selection, or the word at
  the caret; the highlight and the fill take theirs off again where the
  selection has them. Where the text colour would show no change its press opens
  the palette: before one is picked, as the bar starts near black, and on text
  that has it. The arrow opens the palette, whose Other color... is the
  browser's picker in the input.
*/
import { preference } from '../preferences';
import { controlsOf, keepFocus, placeAcross } from './controls';

/*
  The apps' forty colours: eight hues, each from very light to very dark, laid
  out a hue to a column. Named as the apps read them out.
*/
const PALETTE = (() => {
  const hues: [string, string[]][] = [
    ['gray', ['#ffffff', '#bdbdbd', '#757575', '#424242', '#000000']],
    ['red', ['#ffcdd2', '#ef9a9a', '#e53935', '#c62828', '#7f0000']],
    ['orange', ['#ffe0b2', '#ffb74d', '#fb8c00', '#ef6c00', '#8a3800']],
    ['yellow', ['#fff59d', '#ffee58', '#ffeb3b', '#c0a600', '#756500']],
    ['green', ['#c5e1a5', '#a5d6a7', '#43a047', '#2e7d32', '#145218']],
    ['blue', ['#b3e5fc', '#90caf9', '#1e88e5', '#1565c0', '#0d3773']],
    ['purple', ['#e1bee7', '#ce93d8', '#8e24aa', '#6a1b9a', '#38006b']],
    ['pink', ['#f8bbd0', '#f48fb1', '#d81b60', '#ad1457', '#6a0032']],
  ];
  const shades = ['Very light ', 'Light ', '', 'Dark ', 'Very dark '];
  const name = (hue: string, shade: number, hex: string) =>
    hex === '#ffffff'
      ? 'White'
      : hex === '#000000'
        ? 'Black'
        : `${shades[shade]}${shade === 2 ? hue[0].toUpperCase() + hue.slice(1) : hue}`;
  return shades.flatMap((_, shade) => hues.map(([hue, hexes]) => ({ hex: hexes[shade], name: name(hue, shade, hexes[shade]) })));
})();

const HEX = /^#[0-9a-f]{6}$/;
/** The most colours that the palette shows of those picked last. */
const RECENT = 8;
/** And of those the document has. */
const OF_PAGE = 32;

const kept = preference<string[]>('odr-recent-colors', [], (value) => Array.isArray(value));
const recentColours = () => kept.get().filter((c) => HEX.test(c));

function rememberColour(hex: string) {
  const colour = hex.toLowerCase();
  kept.set([colour, ...recentColours().filter((c) => c !== colour)].slice(0, RECENT));
}

/** The tools of a document by name, and those of a pdf as `mark:<name>`. */
interface ColourTool {
  input: HTMLInputElement;
  bar: HTMLElement;
  /** What the palette calls no colour, where the tool can take it off. */
  none?: string;
}

export interface ColourHost {
  /** Gives the selection or the tool the colour, or takes it off with null. */
  apply(tool: string, hex: string | null): void;
  /** The colours the document has, or null where it cannot say. */
  documentColours(): Promise<unknown>;
}

export function createColourTools(root: HTMLElement, signal: AbortSignal, host: ColourHost) {
  const { find, all } = controlsOf(root);
  const palette = find('palette');
  const arrows = all<HTMLButtonElement>('palette-open');
  const textBtn = find<HTMLButtonElement>('text-color');
  const highlightBtn = find<HTMLButtonElement>('highlight');
  const fillBtn = find<HTMLButtonElement>('fill');

  const tools: Record<string, ColourTool> = {
    color: { input: find<HTMLInputElement>('color'), bar: find('color-bar'), none: 'Automatic' },
    highlight: { input: find<HTMLInputElement>('highlight-color'), bar: find('highlight-bar'), none: 'No highlight' },
    fill: { input: find<HTMLInputElement>('fill-color'), bar: find('fill-bar'), none: 'No fill' },
    pen: { input: find<HTMLInputElement>('pen-color'), bar: find('pen-bar') },
  };
  // A mark of a pdf always has a colour, and so has the pen.
  const markBars = all('tool-bar');
  for (const input of all<HTMLInputElement>('tool-color')) {
    const name = input.dataset.viewerToolColor ?? '';
    const bar = markBars.find((b) => b.dataset.viewerToolBar === name);
    if (bar) tools[`mark:${name}`] = { input, bar };
  }

  /** The tool an arrow is for: a pdf has a highlight of its own. */
  function toolOf(arrow: HTMLElement) {
    const name = arrow.dataset.viewerPaletteOpen ?? '';
    return arrow.closest('[data-viewer-mark]') ? `mark:${name}` : name;
  }

  /** The text colour of the selection, null where it has several. */
  let selected: string | null = null;
  let textColourPicked = false;
  /** The tool the open palette is for, and the arrow that opened it, which the
      keyboard goes back to. */
  let openFor: { tool: string; arrow: HTMLElement } | null = null;

  function paintBars() {
    for (const { input, bar } of Object.values(tools)) bar.style.background = input.value;
  }

  function apply(tool: string, hex: string | null) {
    if (hex) {
      tools[tool].input.value = hex;
      rememberColour(hex);
      paintBars();
      if (tool === 'color') textColourPicked = true;
    }
    host.apply(tool, hex);
  }

  /*
    The palette under the arrow of `tool`: the colours picked last, the
    colours the page states once it has listed them, the apps' forty, no
    colour where the tool can take it off, and the browser's picker. A pdf mark's
    colour marks a selection once, or recolours the tool if it is armed.
  */
  function toggle(tool: string, arrow: HTMLElement, fromKeyboard: boolean) {
    if (openFor?.tool === tool) return close();
    openFor = { tool, arrow };
    const recent = recentColours();
    const { none } = tools[tool];
    palette.replaceChildren(
      ...(recent.length ? [section('Recent colors', recent.map(plain))] : []),
      section('Colors', PALETTE),
      ...(none ? [row(none, () => pick(null))] : []),
      row('Other color…', () => {
        close();
        const { input } = tools[tool];
        if (typeof input.showPicker === 'function') input.showPicker();
        else input.click();
      }),
    );
    const at = arrow.getBoundingClientRect();
    palette.hidden = false;
    palette.style.top = `${at.bottom + 4}px`;
    placeAcross(palette, at.left - 8);
    for (const b of arrows) b.setAttribute('aria-expanded', String(b === arrow));
    if (fromKeyboard) palette.querySelector('button')?.focus();
    host.documentColours().then(showPageColours, () => {});
  }

  function close() {
    if (!openFor) return;
    const { arrow } = openFor;
    openFor = null;
    const hadFocus = palette.contains(document.activeElement);
    palette.hidden = true;
    for (const b of arrows) b.setAttribute('aria-expanded', 'false');
    if (hadFocus) arrow.focus();
  }

  function pick(hex: string | null) {
    const tool = openFor?.tool;
    close();
    if (tool) apply(tool, hex);
  }

  /* The page's own colours, between the recent ones and the forty. */
  function showPageColours(colours: unknown) {
    if (!openFor || !Array.isArray(colours)) return;
    const hexes = [...new Set(colours.map((c) => String(c).toLowerCase()))].filter((c) => HEX.test(c)).slice(0, OF_PAGE);
    if (!hexes.length || palette.querySelector('[data-palette-section="Colors on this page"]')) return;
    palette
      .querySelector('[data-palette-section="Colors"]')
      ?.before(section('Colors on this page', hexes.map(plain)));
  }

  const plain = (hex: string) => ({ hex, name: hex });

  function section(title: string, colours: { hex: string; name: string }[]) {
    const box = document.createElement('div');
    box.dataset.paletteSection = title;
    const heading = document.createElement('p');
    heading.textContent = title;
    heading.className = 'mb-1.5 text-xs text-on-surface-variant';
    const grid = document.createElement('div');
    grid.className = 'mb-3 grid grid-cols-8 gap-1';
    for (const { hex, name } of colours) {
      const swatch = button('h-7 w-7 rounded-full border border-outline-variant', () => pick(hex));
      swatch.style.background = hex;
      swatch.title = name;
      swatch.setAttribute('aria-label', name);
      grid.append(swatch);
    }
    box.append(heading, grid);
    return box;
  }

  function row(label: string, press: () => void) {
    const b = button(
      'block w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-container',
      press,
    );
    b.textContent = label;
    return b;
  }

  function button(className: string, press: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    keepFocus(b);
    b.addEventListener('click', press);
    return b;
  }

  keepFocus(textBtn, highlightBtn, fillBtn, ...arrows);
  textBtn.addEventListener('click', (e) => {
    const hex = tools.color.input.value;
    const arrow = arrows.find((b) => toolOf(b) === 'color');
    if (arrow && (!textColourPicked || hex === selected)) {
      toggle('color', arrow, e.detail === 0);
    } else {
      close();
      apply('color', hex);
    }
  });
  // the highlight and the fill come off where the selection has them
  for (const [b, tool] of [
    [highlightBtn, 'highlight'],
    [fillBtn, 'fill'],
  ] as const) {
    b.addEventListener('click', () =>
      apply(tool, b.getAttribute('aria-pressed') === 'true' ? null : tools[tool].input.value),
    );
  }
  for (const [tool, { input }] of Object.entries(tools)) {
    input.addEventListener('change', () => apply(tool, input.value));
  }
  for (const b of arrows) b.addEventListener('click', (e) => toggle(toolOf(b), b, e.detail === 0));

  document.addEventListener('mousedown', (e) => {
    const target = e.target as Node;
    if (!palette.contains(target) && ![textBtn, ...arrows].some((b) => b.contains(target))) close();
  }, { signal });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  }, { signal });
  // A press in the document is the viewer's to report. The palette stays where it
  // opened, so a scroll closes it.
  window.addEventListener('scroll', close, { capture: true, passive: true, signal });
  paintBars();

  return {
    /** The colour of a tool that has one. */
    colourOf: (tool: string) => tools[tool]?.input.value ?? '#000000',
    /** What the selection has. The bars keep the colour picked last, which a
        press applies, as in the apps. */
    showSelection(style: Record<string, unknown>) {
      selected = typeof style.color === 'string' ? style.color : null;
      highlightBtn.setAttribute('aria-pressed', String(typeof style.highlight === 'string'));
      fillBtn.setAttribute('aria-pressed', String(typeof style.fill === 'string'));
    },
    /** A sheet's fill takes the highlight's place. */
    setSheet(on: boolean) {
      highlightBtn.hidden = on;
      fillBtn.hidden = !on;
      for (const b of arrows) {
        if (toolOf(b) === 'highlight') b.hidden = on;
        if (toolOf(b) === 'fill') b.hidden = !on;
      }
    },
    isOpen: () => openFor !== null,
    close,
  };
}
