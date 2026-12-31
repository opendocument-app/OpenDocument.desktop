/*
  Elements that the tab bar and the list of the open documents are made of.
*/
import { icon } from './icons';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const el = document.createElement(tag);
  el.className = className;
  if (el instanceof HTMLButtonElement) el.type = 'button';
  return el;
}

export function iconButton(name: 'close' | 'plus' | 'split', label: string, className: string) {
  const button = element('button', className);
  button.innerHTML = icon(name);
  button.title = button.ariaLabel = label;
  return button;
}

/** The mark of a document with unsaved changes. */
export function unsavedDot() {
  const dot = element('span', 'h-2 w-2 shrink-0 rounded-full bg-primary');
  dot.setAttribute('role', 'img');
  dot.title = dot.ariaLabel = 'Unsaved changes';
  return dot;
}

/** Closes the document `name`. What the button lies on hears no click. */
export function closeButton(name: string, className: string, close: () => void) {
  const button = iconButton('close', `Close: ${name}`, className);
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });
  return button;
}
