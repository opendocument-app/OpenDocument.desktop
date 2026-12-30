/*
  The list of the open documents: a popup under the button in the bar with
  their number, for a window without room for all the tabs.
*/
import { closeButton, element, unsavedDot } from './elements';
import { icon } from './icons';
import { toneOf } from './markup/formats';
import type { OpenDocuments, TabDocument } from './tab-bar';

export interface DocumentListHost<T extends TabDocument> {
  documents(): OpenDocuments<T>;
  show(doc: T): void;
  close(doc: T): void;
  /** Asks for a file to open. */
  pick(): void;
}

function ago(time: number) {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (minutes > -1) return 'just now';
  const say = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  return minutes > -60 ? say.format(minutes, 'minute') : say.format(Math.round(minutes / 60), 'hour');
}

/** `opener` is the button that opens the list. */
export function createDocumentList<T extends TabDocument>(opener: HTMLElement, host: DocumentListHost<T>) {
  const list = element(
    'div',
    'fixed z-50 max-h-[70dvh] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-outline-variant bg-surface p-1.5 shadow-lg',
  );
  list.hidden = true;
  list.setAttribute('role', 'dialog');
  list.ariaLabel = 'Open documents';
  document.body.append(list);

  function rowOf(doc: T, active: T | null) {
    const row = element('div', 'flex items-center rounded-lg transition-colors hover:bg-surface-container');
    const button = element('button', 'flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left');
    const band = element('span', `h-8 w-1 shrink-0 rounded-full bg-current ${toneOf(doc.name)}`);
    const text = element('span', 'min-w-0 flex-1');
    const name = element('span', 'block truncate text-sm font-medium');
    name.textContent = doc.name;
    const when = element('span', 'block text-xs text-on-surface-variant');
    when.textContent = doc === active ? 'Now' : ago(doc.seen);
    text.append(name, when);
    button.append(band, text);
    if (doc.dirty) button.append(unsavedDot());
    if (doc === active) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => host.show(doc));
    row.append(
      button,
      closeButton(
        doc.name,
        'mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface',
        () => host.close(doc),
      ),
    );
    return row;
  }

  function open() {
    list.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    const title = element('p', 'px-2 pb-1 pt-1.5 text-xs font-medium text-on-surface-variant');
    title.textContent = 'Open documents';
    const add = element(
      'button',
      'mt-1 flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left text-sm font-medium transition-colors hover:bg-surface-container',
    );
    add.innerHTML = icon('plus');
    add.append('Open a file');
    add.addEventListener('click', () => {
      close();
      host.pick();
    });
    // The one shown, then the last seen. The tabs keep the order they opened in.
    const { docs, active } = host.documents();
    const seen = (doc: T) => (doc === active ? Infinity : doc.seen);
    const rows = [...docs].sort((a, b) => seen(b) - seen(a) || 0);
    list.replaceChildren(title, ...rows.map((doc) => rowOf(doc, active)), add);
    const box = opener.getBoundingClientRect();
    list.style.top = `${box.bottom + 6}px`;
    list.style.left = `${Math.max(8, Math.min(box.right - list.offsetWidth, window.innerWidth - list.offsetWidth - 8))}px`;
    list.querySelector('button')?.focus();
  }

  function close() {
    const focused = list.contains(document.activeElement);
    list.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    if (focused) opener.focus();
  }

  opener.addEventListener('click', () => (list.hidden ? open() : close()));
  document.addEventListener('mousedown', (e) => {
    const target = e.target as Node;
    if (!list.hidden && !list.contains(target) && !opener.contains(target)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !list.hidden) close();
  });

  return { isOpen: () => !list.hidden, open, close };
}
