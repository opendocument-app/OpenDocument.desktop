/*
  Everything that the viewer needs from the operating system, over Tauri.
  The viewer does not import Tauri itself.
*/
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { message, open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';

export async function readFile(path: string): Promise<Uint8Array> {
  const buffer = await invoke<ArrayBuffer>('read_file', { path });
  return new Uint8Array(buffer);
}

export async function writeFile(path: string, bytes: Uint8Array): Promise<void> {
  // A raw body, so the bytes do not go through JSON. The path goes in a
  // header, which takes only ASCII.
  await invoke('write_file', bytes, { headers: { 'x-path': encodeURIComponent(path) } });
}

/** A document with changes nobody saved, in the data directory of the app. */
export interface Checkpoint {
  id: string;
  name: string;
  /** The mime type of the document. Older ones do not say it. */
  kind?: string;
  /** Where the original is; null for a document that has no file. */
  path: string | null;
  /** The original as it was opened. */
  origin: Origin | null;
  position: unknown;
  time: number;
}

export interface Origin {
  size: number;
  modified: number;
}

export function fileOrigin(path: string) {
  return invoke<Origin | null>('file_origin', { path });
}

/** Stores one. The one before stays until this one is complete. */
export async function keepCheckpoint(about: Checkpoint, bytes: Uint8Array): Promise<void> {
  await invoke('keep_checkpoint', bytes, { headers: { 'x-about': encodeURIComponent(JSON.stringify(about)) } });
}

/** Keeps the raw changes beside the last checkpoint that could be made. */
export function keepLog(id: string, log: string) {
  return invoke<void>('keep_log', { id, log });
}

/** The checkpoints that no window has open, the newest first. */
export async function checkpoints(): Promise<Checkpoint[]> {
  return (await invoke<Checkpoint[]>('list_checkpoints')).sort((a, b) => b.time - a.time);
}

export async function checkpointBytes(id: string): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>('read_checkpoint', { id }));
}

export function dropCheckpoint(id: string) {
  return invoke<void>('drop_checkpoint', { id });
}

/** Deletes one that no window has open. */
export function discardCheckpoint(id: string) {
  return invoke<void>('discard_checkpoint', { id });
}

/** False where another document has it open. */
export function holdCheckpoint(id: string) {
  return invoke<boolean>('hold_checkpoint', { id });
}

export function freeCheckpoint(id: string) {
  return invoke<void>('free_checkpoint', { id });
}

export function baseName(path: string) {
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1) || path;
}

export function dirName(path: string) {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return cut > 0 ? path.slice(0, cut) : '';
}

export async function pickFiles(extensions: string[]): Promise<string[]> {
  const picked = await openDialog({
    multiple: true,
    directory: false,
    filters: [
      { name: 'Documents', extensions },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return picked ? [picked].flat() : [];
}

/** A path to save to. The extension stays the one of the format; an empty
    one takes any name. */
export async function pickSaveTarget(suggested: string, extension: string): Promise<string | null> {
  const picked = await saveDialog({
    defaultPath: suggested,
    filters: extension ? [{ name: extension.toUpperCase(), extensions: [extension] }] : [],
  });
  if (!picked) return null;
  return !extension || /\.[^./\\]+$/.test(baseName(picked)) ? picked : `${picked}.${extension}`;
}

/** What to do with changes nobody saved. The first button is the default, and
 *  Escape is Cancel. */
export async function askToSave(name: string, canSave: boolean): Promise<'save' | 'discard' | 'cancel'> {
  const [yes, no, cancel] = ['Save', 'Discard changes', 'Cancel'];
  const answer = await message(`${name} has changes that are not saved. If you discard them, they are lost.`, {
    title: 'Unsaved changes',
    kind: 'warning',
    buttons: canSave ? { yes, no, cancel } : { ok: no, cancel },
  });
  return answer === yes ? 'save' : answer === no ? 'discard' : 'cancel';
}

export function setTitle(title: string) {
  return getCurrentWindow().setTitle(title);
}

/** Asks before the window closes. The handler returns false to keep it open. */
export function onCloseRequested(allow: () => Promise<boolean>) {
  return getCurrentWindow().onCloseRequested(async (event) => {
    if (!(await allow())) event.preventDefault();
  });
}

/** The window goes to the background. */
export function onLeave(handler: () => void) {
  return getCurrentWindow().onFocusChanged(({ payload: focused }) => {
    if (!focused) handler();
  });
}

export function onFocus(handler: (focused: boolean) => void) {
  return getCurrentWindow().onFocusChanged(({ payload }) => handler(payload));
}

export type TitleButton = 'minimize' | 'maximize' | 'close';

/** The buttons that the page draws, by side. The Rust side sets it before the
    page runs; without it the window has a title bar of its own. */
export function titleBar() {
  return (window as { __TITLE_BAR__?: { system: string; left: TitleButton[]; right: TitleButton[] } }).__TITLE_BAR__;
}

export function dragWindow() {
  return getCurrentWindow().startDragging();
}

export function titleAction(action: 'minimize' | 'maximize' | 'double-click') {
  return invoke<void>('title_action', { action });
}

/** The window came to a screen of another scale. */
export function onScale(handler: () => void) {
  return getCurrentWindow().onScaleChanged(handler);
}

export function isMaximized() {
  return getCurrentWindow().isMaximized();
}

export function isFullscreen() {
  return getCurrentWindow().isFullscreen();
}

/** Opens the menu bar as a menu at a place in the window. */
export function showMenu(x: number, y: number) {
  return invoke<void>('show_menu', { x, y });
}

/** Tells Windows where the maximize button is, for its snap layouts. */
export function maximizeArea(area: [number, number, number, number] | null) {
  return invoke<void>('maximize_area', { area });
}

/** On Windows the system has the mouse over that button: `hover`, `press` or
    nothing. */
export function onMaximizeLook(handler: (look: string) => void) {
  return hear('maximize-look', handler);
}

export function closeWindow() {
  return getCurrentWindow().close();
}

/* Without a target, an event for one window reaches the others too. */
function hear<T>(event: string, handler: (payload: T) => void) {
  return listen<T>(event, ({ payload }) => handler(payload), { target: getCurrentWindow().label });
}

/** The files that the operating system gave this window, now and later. */
export async function onOpenPaths(handler: (paths: string[]) => void) {
  await hear('open-paths', handler);
  const launch = await invoke<string[]>('take_launch');
  if (launch.length) handler(launch);
}

/** One new window for each path, or an empty one. `at` is a place on the screen. */
export function openWindows(paths: string[], at?: [number, number]) {
  return invoke('open_window', { paths, at: at ?? null });
}

/** Tells which files this window has open. */
export function tellOpen(paths: string[]) {
  return invoke<void>('tell_open', { paths });
}

/** The path under which this window has the file open, or null. Where another
    window has it, that window comes to the front with `hand` to open, or the
    path, and the answer is empty. */
export function findOpen(path: string, hand?: string) {
  return invoke<string | null>('find_open', { path, hand: hand ?? null });
}

/** Where a file is open: its path in this window, and whether another has it. */
export function openAt(path: string) {
  return invoke<[string | null, boolean]>('open_at', { path });
}

export function onMenu(handler: (id: string) => void) {
  return hear('menu', handler);
}

export function setMenuCheck(id: string, checked: boolean) {
  return invoke('set_menu_check', { id, checked });
}

/** Files that are dragged over the window, by path. */
export function onDragDrop(handlers: {
  enter: () => void;
  leave: () => void;
  drop: (paths: string[]) => void;
}) {
  return getCurrentWebview().onDragDropEvent((event) => {
    const p = event.payload;
    if (p.type === 'enter') handlers.enter();
    else if (p.type === 'leave') handlers.leave();
    else if (p.type === 'drop') {
      handlers.leave();
      if (p.paths.length) handlers.drop(p.paths);
    }
  });
}

export function startPrint(title: string, html: string) {
  return invoke('start_print', { title, html });
}

const LINK_SCHEMES = /^(https?|mailto):/i;

/** Opens a link of a document in the browser of the system. */
export function openLink(href: string) {
  if (LINK_SCHEMES.test(href)) void openUrl(href);
}

export function smokePath() {
  return invoke<{ path: string; save_to: string | null; password: string | null } | null>('smoke_path');
}

export function smokeReport(ok: boolean, detail: string) {
  return invoke('smoke_report', { ok, detail });
}

export interface Recent {
  path: string;
  name: string;
  openedAt: number;
}

const RECENTS_KEY = 'recents';
const RECENTS_MAX = 20;

export function recents(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((r) => typeof r?.path === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberRecent(path: string) {
  const list = recents().filter((r) => r.path !== path);
  list.unshift({ path, name: baseName(path), openedAt: Date.now() });
  localStorage.setItem(RECENTS_KEY, JSON.stringify(list.slice(0, RECENTS_MAX)));
}

export function forgetRecent(path: string) {
  localStorage.setItem(RECENTS_KEY, JSON.stringify(recents().filter((r) => r.path !== path)));
}

export function clearRecents() {
  localStorage.removeItem(RECENTS_KEY);
}

export function setting(key: string, fallback: boolean): boolean {
  const value = localStorage.getItem(`setting.${key}`);
  return value === null ? fallback : value === 'true';
}

export function setSetting(key: string, value: boolean) {
  localStorage.setItem(`setting.${key}`, String(value));
}
