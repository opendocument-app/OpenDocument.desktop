/*
  The markup of the pane of a document, ported from the viewer of the website
  (`src/components/viewer/Chrome.astro`). The viewer finds every control by its
  `data-viewer-*` attribute.

  A pane is the start screen or a document. Its parts are cells of the grid of
  the window (see `styles.css`).
*/
import { icon } from '../icons';
import { barClass, home, pill, round } from './common';
import { overview, overviewMenu, sheets } from './parts';
import { strip } from './strip';

const bar = () => `<div class="${barClass}">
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
</div>`;

const search = () => `<div data-viewer-find hidden class="flex shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container px-4 py-1.5">
  ${icon('search', 'h-4 w-4 shrink-0 text-on-surface-variant')}
  <input data-viewer-find-text type="search" aria-label="Search for" placeholder="Search" autocomplete="off" spellcheck="false" class="h-7 min-w-0 flex-1 rounded-full border border-outline bg-surface px-3 text-sm outline-none focus:border-primary" />
  <p data-viewer-find-count aria-live="polite" class="shrink-0 text-xs tabular-nums text-on-surface-variant"></p>
  <button data-viewer-find-previous type="button" disabled title="Previous hit (Shift+Enter)" aria-label="Previous hit" class="${round}">${icon('chevron', 'h-4 w-4 rotate-180')}</button>
  <button data-viewer-find-next type="button" disabled title="Next hit (Enter)" aria-label="Next hit" class="${round}">${icon('chevron')}</button>
  <button data-viewer-find-close type="button" title="Close the search (Escape)" aria-label="Close the search" class="${round}">${icon('close')}</button>
</div>`;

const popups = () => `<!-- What the comment button opens. The comment goes where the caret is; after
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

<div data-viewer-palette hidden role="dialog" aria-label="Colors" class="fixed z-50 w-[17.5rem] rounded-xl border border-outline-variant bg-surface p-3 shadow-lg"></div>`;

const messages = () => `<p data-viewer-alert hidden class="shrink-0 border-b border-outline-variant px-4 py-2 text-xs leading-relaxed"></p>
<p data-viewer-stale hidden class="shrink-0 border-b border-outline-variant bg-surface-variant/40 px-4 py-2 text-xs leading-relaxed text-on-surface-variant"></p>
<p data-viewer-cut hidden class="shrink-0 border-b border-outline-variant bg-surface-variant/40 px-4 py-2 text-xs leading-relaxed text-on-surface-variant"></p>`;

/* A document that opens, or asks for its password: in the middle of the pane,
   and from the top where the pane is too low for it. */
const openingPanel = () => `
<div data-viewer-panel class="h-full overflow-y-auto">
  <div class="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center px-5 py-8 text-center [overflow-wrap:anywhere]">
    <div data-viewer-spinner class="h-8 w-8 shrink-0 animate-spin rounded-full border-[3px] border-outline-variant border-t-primary"></div>
    <span data-viewer-lock hidden class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">${icon('lock', 'h-6 w-6')}</span>
    <h1 data-viewer-status class="mt-4 text-2xl font-semibold tracking-tight"></h1>
    <p data-viewer-hint class="mt-1 text-sm text-on-surface-variant"></p>

    <form data-viewer-password hidden class="mt-6 flex w-full max-w-sm flex-col gap-3">
      <input data-viewer-password-input aria-label="Password" type="password" autocomplete="off" spellcheck="false" placeholder="Password" class="w-full rounded-full border border-outline-variant bg-surface px-4 py-2.5 text-sm outline-none focus:border-primary" />
      <div class="flex items-center justify-center gap-3">
        <button type="submit" class="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-on-primary transition-opacity hover:opacity-90">Open</button>
        <button data-viewer-password-cancel type="button" class="rounded-full border border-outline-variant px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-container">Cancel</button>
      </div>
    </form>
  </div>
</div>`;

/** A document. */
export function paneMarkup() {
  return `
<div data-pane-head>
${bar()}

${search()}

${strip()}

${popups()}

${messages()}</div>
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
