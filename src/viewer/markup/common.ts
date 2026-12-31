/*
  What more than one part of the markup has: the round buttons, the bar, and
  the name of the app in it.
*/
import { icon, logo } from '../icons';

export const round =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline transition-colors hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent';
/** The look of a button while it is pressed. */
export const pressedLook = 'aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary';
/** And while what it opens is open. */
export const openedLook = 'aria-expanded:border-primary aria-expanded:bg-primary aria-expanded:text-on-primary';

/** The label of a control that has no text, for the mouse and for a screen reader. */
export const named = (label: string) => `title="${label}" aria-label="${label}"`;

/** Makes a button of a kind: `attributes` are its own, `face` is what shows. */
export type ButtonOf = (attributes: string, label: string, face: string) => string;

export const roundButton: ButtonOf = (attributes, label, face) =>
  `<button ${attributes} type="button" ${named(label)} class="${round}">${face}</button>`;

/** Both are in several places, each time as buttons of another kind. */
export const undoAndRedo = (button: ButtonOf) =>
  button('data-viewer-undo disabled', 'Undo', icon('undo')) + button('data-viewer-redo disabled', 'Redo', icon('redo'));

export const barClass = 'flex shrink-0 items-center gap-3 border-b border-outline-variant bg-surface-container px-3 py-2';

/* What a bar shows without a document: the name of the app, and the tabs. */
export const home = () => `
  <div data-viewer-home class="flex h-7 shrink-0 items-center gap-2 font-semibold tracking-tight">
    ${logo('h-7 w-7')}
    <span class="hidden text-sm sm:inline [[data-tabs]_&]:hidden">OpenDocument&nbsp;Reader</span>
  </div>
  <div data-shell-tabs class="flex min-w-0 flex-1 empty:hidden"></div>`;
