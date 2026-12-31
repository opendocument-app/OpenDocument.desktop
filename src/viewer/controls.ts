/*
  The controls in the markup of a pane, by their `data-viewer-*` attribute, and
  how they and their popups behave.
*/

export function controlsOf(root: HTMLElement) {
  return {
    /** The one control of that name, which has to be there. */
    find<T extends HTMLElement = HTMLElement>(name: string) {
      const el = root.querySelector<T>(`[data-viewer-${name}]`);
      if (!el) throw new Error(`viewer: no [data-viewer-${name}]`);
      return el;
    },
    all: <T extends HTMLElement = HTMLElement>(name: string) => [
      ...root.querySelectorAll<T>(`[data-viewer-${name}]`),
    ],
  };
}

/** A press on these leaves the focus where it is, such as on the selection in
    the document. */
export function keepFocus(...controls: HTMLElement[]) {
  for (const control of controls) control.addEventListener('mousedown', (e) => e.preventDefault());
}

/** `outside` hears of a press on none of `parts`. */
export function onPressOutside(parts: () => HTMLElement[], outside: () => void, signal?: AbortSignal) {
  document.addEventListener('mousedown', ({ target }) => {
    if (!parts().some((part) => part.contains(target as Node))) outside();
  }, { signal });
}

/** Puts an open popup at `left`, or as near to it as the window has room. */
export function placeAcross(popup: HTMLElement, left: number) {
  const most = window.innerWidth - popup.offsetWidth - 8;
  popup.style.left = `${Math.max(8, Math.min(left, most))}px`;
}
