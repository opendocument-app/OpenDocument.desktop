/*
  What the start screen and the pane of a document have in common: the classes
  of their buttons, the name of the app in the bar, and the panel without a
  document.
*/
import { logo } from '../icons';

export const divider = 'mx-0.5 sm:mx-1.5 h-5 w-px shrink-0 bg-outline-variant';
export const round =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline transition-colors hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
/* Round in a narrow window, and with its word in a wide one. */
export const pill =
  'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-outline text-xs font-medium transition-colors hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
export const tool =
  'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border border-transparent px-1.5 text-sm leading-none transition-colors hover:bg-surface aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary disabled:opacity-40';
export const select =
  'h-6 cursor-pointer rounded-md border border-transparent bg-transparent py-0 pl-1.5 pr-1 text-xs text-on-surface-variant transition-colors hover:bg-surface disabled:opacity-40';

export const barClass = 'flex shrink-0 items-center gap-3 border-b border-outline-variant bg-surface-container px-3 py-2';

/* What a bar shows without a document: the name of the app, and the tabs. */
export const home = () => `
  <div data-viewer-home class="flex h-7 shrink-0 items-center gap-2 font-semibold tracking-tight">
    ${logo('h-7 w-7')}
    <span class="hidden text-sm sm:inline [[data-tabs]_&]:hidden">OpenDocument&nbsp;Reader</span>
  </div>
  <div data-shell-tabs class="flex min-w-0 flex-1 empty:hidden"></div>`;

/* What a pane shows without a document. The whole of it takes a drop; its
   border is transparent until a file is dragged over it. */
export const panel = (icon: string, title: string, rest: string) => `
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
