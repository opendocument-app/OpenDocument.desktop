/*
  The start screen: new documents, a way to open a file, the recent files, and
  the checkpoints that can be restored. It opens nothing itself, so it is a pane
  without a document.
*/
import type { Backend } from '../core/backend';
import * as platform from '../platform';
import { clearRecents, forgetRecent, recentFiles, type Recent } from '../recents';
import { choiceButton } from './alert';
import { controlsOf } from './controls';
import { timeOf } from './kept-changes';
import { toneOf } from './markup/formats';
import { recentItem, startMarkup } from './markup/start';

const TITLE = 'Start';
const HINT = 'Make a new document, or open one. You can also drop a file anywhere in this window.';

const DROP_ACTIVE = ['border-primary', 'bg-primary-container/30'];

export interface StartScreenHost {
  openFile(path: string): Promise<void>;
  /** Opens a new document of the type that the name states. */
  openBlank(name: string): Promise<void>;
  restore(kept: platform.Checkpoint): Promise<void>;
}

export type StartScreen = ReturnType<typeof mountStartScreen>;

/** `engine` says which types of files there are. */
export function mountStartScreen(root: HTMLElement, engine: Backend, host: StartScreenHost) {
  root.innerHTML = startMarkup();
  const { find, all } = controlsOf(root);
  const zone = find('zone');
  const status = find('status');
  const hint = find('hint');
  const recentsBox = find('recents');
  const recentsList = find('recents-list');
  const keptList = find('kept');

  function say(title: string, detail: string, isError = false) {
    status.textContent = title;
    hint.textContent = detail;
    status.classList.toggle('text-red-600', isError);
    status.classList.toggle('dark:text-red-400', isError);
    paintRecents();
    void paintKept();
  }

  function paintRecents() {
    const recents = recentFiles();
    recentsBox.hidden = !recents.length;
    recentsList.replaceChildren(...recents.map(recentRow));
  }

  function recentRow({ name, path }: Recent) {
    const holder = document.createElement('template');
    holder.innerHTML = recentItem().trim();
    const row = holder.content.firstElementChild as HTMLElement;
    const { find } = controlsOf(row);
    const badge = find('recent-badge');
    const dot = name.lastIndexOf('.');
    badge.textContent = dot < 0 ? '' : name.slice(dot + 1, dot + 5);
    badge.classList.add(toneOf(name));
    find('recent-name').textContent = name;
    find('recent-path').textContent = platform.dirName(path);
    row.title = path;
    find('recent-open').addEventListener('click', () => void host.openFile(path));
    find('recent-forget').addEventListener('click', () => {
      forgetRecent(path);
      paintRecents();
    });
    return row;
  }

  async function paintKept() {
    const kept = await platform.checkpoints().catch(() => []);
    keptList.hidden = !kept.length;
    keptList.replaceChildren(...kept.map(keptRow));
  }

  function keptRow(kept: platform.Checkpoint) {
    const row = document.createElement('li');
    row.className = 'flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 text-sm';
    row.title = kept.path ?? '';
    const text = document.createElement('span');
    text.className = 'min-w-0 flex-1 basis-56';
    const name = document.createElement('span');
    name.className = 'block truncate font-medium';
    name.textContent = kept.name;
    const when = document.createElement('span');
    when.className = 'block text-xs text-on-surface-variant';
    when.textContent = `Unsaved changes from ${timeOf(kept.time)} were kept.`;
    text.append(name, when);
    row.append(
      text,
      choiceButton(['Restore', () => void host.restore(kept)]),
      choiceButton(['Discard', () => void platform.discardCheckpoint(kept.id).then(paintKept)]),
    );
    return row;
  }

  /** Asks for files, and opens them. */
  async function pick() {
    await engine.load().catch(() => {});
    let extensions = ['*'];
    try {
      extensions = [...new Set(engine.fileTypes().flatMap((t) => (t.capabilities?.translateHtml ? t.extensions : [])))];
    } catch {
      // Any file, then. Opening it says what is wrong with the engine.
    }
    for (const path of await platform.pickFiles(extensions)) await host.openFile(path);
  }

  find('pick').addEventListener('click', () => void pick());
  for (const button of all('blank')) {
    button.addEventListener('click', () => void host.openBlank(`Untitled.${button.dataset.viewerBlank}`));
  }
  find('recents-clear').addEventListener('click', () => {
    clearRecents();
    paintRecents();
  });

  /** It shows again: there can be other files and checkpoints, and what did not
      open is old. */
  const refresh = () => say(TITLE, HINT);
  refresh();

  return {
    pick,
    refresh,
    /** Says what did not open. */
    fail: (message: string, detail: string) => say(message, detail, true),
    /** A file is dragged over the window. */
    highlight(on: boolean) {
      zone.classList.toggle('border-dashed', !on);
      for (const c of DROP_ACTIVE) zone.classList.toggle(c, on);
    },
  };
}
