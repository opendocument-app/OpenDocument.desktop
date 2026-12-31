/*
  The files opened last, for the start screen.
*/
import { baseName } from './file-names';
import { preference } from './preferences';

export interface Recent {
  path: string;
  name: string;
  openedAt: number;
}

const MOST = 20;
const NONE: Recent[] = [];

const kept = preference<Recent[]>('recents', NONE, (value) => Array.isArray(value));

export function recentFiles(): Recent[] {
  return kept.get().filter((r) => typeof r?.path === 'string');
}

const without = (path: string) => recentFiles().filter((r) => r.path !== path);

export function rememberRecent(path: string) {
  kept.set([{ path, name: baseName(path), openedAt: Date.now() }, ...without(path)].slice(0, MOST));
}

export function forgetRecent(path: string) {
  kept.set(without(path));
}

export function clearRecents() {
  kept.set(NONE);
}
