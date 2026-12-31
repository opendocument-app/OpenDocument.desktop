/*
  The markup of the start screen: the new documents, the way to open a file, and
  the recent ones. It is the web app's one, without samples.
*/
import { icon } from '../icons';
import { barClass, home } from './common';
import { band, BLANKS, ink, type Kind } from './formats';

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

/* As on the web app: new documents first, then a way to open a file, then the
   recent documents. The whole of it takes a drop; its border is transparent
   until a file is dragged over it. */
const startPanel = () => `
<div data-viewer-zone class="h-full overflow-y-auto border-2 border-transparent transition-colors">
  <div class="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
    <h1 data-viewer-status class="text-2xl font-semibold tracking-tight">Start</h1>
    <p data-viewer-hint class="mt-1 text-sm text-on-surface-variant"></p>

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
    </div>
  </div>
</div>`;

/** The start screen. */
export function startMarkup() {
  return `
<div data-pane-head><div class="${barClass}">${home()}</div></div>
<div data-pane-main class="min-h-0 min-w-0">${startPanel()}</div>`;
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
