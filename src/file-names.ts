/*
  The parts of a path, with the separators of every system.
*/

const lastSeparator = (path: string) => Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));

export const baseName = (path: string) => path.slice(lastSeparator(path) + 1) || path;

export const dirName = (path: string) => path.slice(0, Math.max(0, lastSeparator(path)));

/** In small letters, without the dot; empty where the name has none. */
export function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}
