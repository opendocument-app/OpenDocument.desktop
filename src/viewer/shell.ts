/*
  Several documents in one window, ported from the website
  (`src/scripts/shell.ts`). Every document has a viewer of its own, with its
  own bar, frame and state, in a pane of the grid; the start screen is a pane
  too. A pane never moves in the page, because a frame that moves loads again.
  The bar of the pane last touched shows, with the tabs in the place of the
  name. A document out of sight stays laid out, so it keeps its place.

  The differences from the website: the menu and the close button of the window
  come here, a tab dragged out becomes a window, and a file that another window
  has open shows there.
*/
import { baseName } from '../file-names';
import * as platform from '../platform';
import { darkenDocuments } from '../preferences';
import { createDocumentList } from './document-list';
import type { StartScreen, StartScreenHost } from './start-screen';
import { createTabBar, type TabDocument } from './tab-bar';
import type { Viewer } from './viewer';

/** Room for tabs and for two documents beside each other. */
const WIDE = window.matchMedia('(min-width: 800px)');

const APP_NAME = 'OpenDocument Reader';

interface Doc extends TabDocument {
  root: HTMLElement;
  viewer: Viewer;
  loading: boolean;
  /** The checkpoint it was made for. */
  kept: string | null;
}

export interface PaneEvents {
  onDocument(doc: { name: string; path: string | null }): void;
  onDirty(dirty: boolean): void;
  onTouch(): void;
  /** It asks what to do with its changes, so it has to be seen. */
  onAsk(): void;
  /** The document is on the screen, or went from it. */
  onShown(): void;
  onFailed(message?: string, detail?: string): void;
  /** It says something while its bar does not show. */
  onAlert(message: string): void;
  isActive(): boolean;
  /** Another document has the file, here or in another window. */
  isOpen(path: string): Promise<boolean>;
  /** Ctrl+Tab in the document. */
  onNext(step: number): void;
}

type Job = (viewer: Viewer) => Promise<void>;

export interface ShellOptions {
  stage: HTMLElement;
  start(root: HTMLElement, host: StartScreenHost): StartScreen;
  mount(root: HTMLElement, pane: PaneEvents): Viewer;
}

export function startShell({ stage, start, mount }: ShellOptions) {
  const homeRoot = stage.appendChild(document.createElement('div'));
  const docs: Doc[] = [];
  /** The document last touched; null while the start screen shows. */
  let active: Doc | null = null;
  /** The left and the right document, while two show. */
  let pair: [Doc, Doc] | null = null;
  const inPair = (doc: Doc | null) => pair !== null && doc !== null && pair.includes(doc);
  const two = () => WIDE.matches && inPair(active);

  const home = start(homeRoot, { openFile, openBlank, restore });

  const documents = () => ({
    docs,
    active,
    shown: two() ? [...pair!] : active ? [active] : [],
    wide: WIDE.matches,
  });
  const tabBar = createTabBar<Doc>({
    documents,
    show,
    close: (doc) => void close(doc),
    moveOut: (doc, at) => void moveOut(doc, at),
    split,
    add: () => show(null),
  });
  const list = createDocumentList<Doc>(tabBar.count, {
    documents,
    show,
    close: (doc) => void close(doc),
    pick: () => void home.pick(),
  });

  function paintTitle() {
    void platform.setTitle(!active ? APP_NAME : active.dirty ? `${active.name} — Edited` : active.name);
  }

  /** The other windows know what is open here. A look for a file waits for it. */
  let told: Promise<unknown> = Promise.resolve();
  function tell() {
    const paths = docs.flatMap((d) => d.path ?? []);
    told = told.then(() => platform.tellOpen(paths)).catch((e) => console.warn(e));
  }

  function paint() {
    stage.toggleAttribute('data-split', two());
    for (const pane of [null, ...docs]) {
      const root = pane?.root ?? homeRoot;
      const on = pane === active;
      const seen = on || (two() && inPair(pane));
      root.dataset.pane = !seen ? 'away' : two() && pane === pair![1] ? 'right' : 'left';
      root.toggleAttribute('data-active', on);
      root.toggleAttribute('data-tabs', WIDE.matches && docs.length > 1);
      root.querySelector<HTMLElement>('[data-pane-main]')!.inert = !seen;
    }
    // The bar of a document that still opens, or asks for its password, is not
    // there yet.
    const root = active?.root ?? homeRoot;
    const opened = root.querySelector('[data-viewer-open]:not([hidden])') !== null;
    tabBar.moveTo(root.querySelector(opened ? '[data-viewer-tabs]' : '[data-shell-tabs]'));
    paintTitle();
  }

  /** Brings a document to the front, in the half last touched where two show. */
  function show(doc: Doc | null) {
    if (doc && !docs.includes(doc)) return;
    list.close();
    const before = active;
    if (before !== doc) {
      before?.viewer.hide();
      before?.viewer.leave();
    }
    if (before) before.seen = Date.now();
    if (doc) {
      doc.seen = Date.now();
      if (pair && !inPair(doc) && inPair(before)) pair[pair.indexOf(before!)] = doc;
    } else {
      home.refresh();
    }
    active = doc;
    paint();
  }

  const lately = (but: (Doc | null)[]) =>
    docs.filter((d) => !but.includes(d)).sort((a, b) => b.seen - a.seen)[0] ?? null;

  /** The documents whose question is on the screen. */
  const asking = new Set<Doc>();

  /* True if the document may go, after a question where it has changes. */
  async function mayGo(doc: Doc) {
    if (asking.has(doc)) return false;
    asking.add(doc);
    try {
      return await doc.viewer.mayGo();
    } finally {
      asking.delete(doc);
    }
  }

  async function close(doc: Doc) {
    if (await mayGo(doc)) remove(doc);
  }

  function remove(doc: Doc) {
    if (!docs.includes(doc)) return;
    docs.splice(docs.indexOf(doc), 1);
    const rest = pair?.find((d) => d !== doc) ?? null;
    const paired = inPair(doc);
    if (paired) pair = null;
    const listed = list.isOpen();
    if (doc === active) {
      active = null;
      show((paired && rest) || lately([]));
    } else {
      paint();
    }
    doc.viewer.dispose();
    doc.root.remove();
    tell();
    if (listed && docs.length) list.open();
    else list.close();
  }

  /* The document goes to a window of its own, with its changes and its place. */
  async function moveOut(doc: Doc, at?: [number, number]) {
    if (docs.length < 2 && active) return;
    const moved = await doc.viewer.handOver();
    if (!moved) return show(doc);
    remove(doc);
    await told;
    try {
      await platform.openWindow({ type: 'moved', document: moved }, at);
    } catch (e) {
      console.warn(e);
      await takeMoved(moved);
    }
  }

  async function takeMoved(moved: platform.Moved) {
    if (moved.kept) {
      const kept = (await platform.checkpoints()).find((c) => c.id === moved.kept);
      if (kept) await restore(kept);
    } else if (moved.path) {
      await openFile(moved.path, moved.position);
    } else {
      await openBlank(moved.name);
    }
  }

  /* Two documents side by side, or one again. */
  function split() {
    if (two()) pair = null;
    else {
      const other = lately([active]);
      if (!active || !other) return;
      pair = docs.indexOf(active) < docs.indexOf(other) ? [active, other] : [other, active];
    }
    paint();
  }

  /* The next tab, and after the last the first. */
  function next(step: number) {
    if (!docs.length) return;
    const at = active ? docs.indexOf(active) + step : step > 0 ? 0 : -1;
    show(docs[(at + docs.length) % docs.length]);
    active?.viewer.focus();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    next(e.shiftKey ? -1 : 1);
  });

  /* A press on a half, outside of its document, which reports its own. */
  function touched(doc: Doc) {
    list.close();
    if (doc !== active && two() && inPair(doc)) show(doc);
  }

  // One at a time, so the same file twice in a drop is found open.
  let turn: Promise<void> = Promise.resolve();
  function inTurn(step: () => Promise<void>) {
    const done = turn.then(step);
    turn = done.catch((e) => console.error(e));
    return done;
  }

  /* The document of that file here, or `away` where another window has it. That
     window comes to the front, and opens `instead` where that is given. */
  async function findOpen(path: string, instead?: platform.Arrival) {
    await told;
    const found = await platform.findOpen(path, instead);
    if (found.at === 'elsewhere') return 'away';
    return (found.at === 'here' && docs.find((d) => d.path === found.path)) || null;
  }

  function open(job: Job, name: string, path?: string) {
    return inTurn(async () => {
      const same = path ? await findOpen(path) : null;
      if (same === 'away') return;
      if (!same) return add(job, name, path ?? null);
      show(same);
      if (!same.loading) void same.viewer.lookAgain();
    });
  }

  function restore(kept: platform.Checkpoint) {
    return inTurn(async () => {
      const mine = docs.find((d) => d.kept === kept.id || d.viewer.kept() === kept.id);
      if (mine) return show(mine);
      // Another window has it, or it is gone.
      if (!(await platform.checkpoints()).some((c) => c.id === kept.id)) return home.refresh();
      const moved: platform.Arrival = { type: 'moved', document: { name: kept.name, kept: kept.id } };
      const same = kept.path ? await findOpen(kept.path, moved) : null;
      if (same === 'away') return;
      const job: Job = (v) => v.restore(kept);
      if (!same) return add(job, kept.name, kept.path, kept.id);
      show(same);
      // Changes there stay, and the checkpoint stays in the list.
      if (same.dirty || same.loading) return;
      same.kept = kept.id;
      run(same, job);
    });
  }

  /* The file opens on its own time: a password can take long. */
  function run(doc: Doc, job: Job) {
    doc.loading = true;
    void job(doc.viewer).finally(() => {
      doc.loading = false;
      doc.kept = null;
    });
  }

  function add(job: Job, name: string, path: string | null, kept: string | null = null) {
    const root = stage.appendChild(document.createElement('div'));
    const doc: Doc = { root, name, path, dirty: false, seen: Date.now(), viewer: null!, loading: false, kept };
    doc.viewer = mount(root, {
      onDocument(about) {
        const other = doc.path !== about.path;
        doc.name = about.name;
        doc.path = about.path;
        if (other) tell();
        if (docs.includes(doc)) paint();
      },
      onDirty(dirty) {
        doc.dirty = dirty;
        tabBar.paint();
        paintTitle();
      },
      onTouch: () => touched(doc),
      onAsk: () => {
        if (doc !== active) show(doc);
      },
      onShown: () => {
        if (doc === active) paint();
      },
      onFailed(message, detail) {
        // Closed while it was opening.
        if (!docs.includes(doc)) return;
        const inUse = doc !== active ? active : null;
        remove(doc);
        if (message) {
          if (inUse?.viewer.warn(`${message} ${detail ?? ''}`.trim())) return;
          show(null);
          home.fail(message, detail ?? '');
        }
      },
      onNext: next,
      onAlert: (message) => {
        active?.viewer.warn(message.includes(doc.name) ? message : `${doc.name}: ${message}`);
      },
      isActive: () => doc === active,
      async isOpen(path) {
        await told;
        const { here, elsewhere } = await platform.whereOpen(path);
        return elsewhere || docs.some((d) => d !== doc && here !== null && d.path === here);
      },
    });
    root.querySelector('[data-pane-main]')!.addEventListener('pointerdown', () => touched(doc));
    root.querySelector('[data-pane-foot]')!.addEventListener('pointerdown', () => touched(doc));
    docs.push(doc);
    show(doc);
    if (path) tell();
    run(doc, job);
  }

  function openFile(path: string, position: platform.Moved['position'] = null) {
    return open((v) => v.openPath(path, position), baseName(path), path);
  }

  /* A new document of the type that the name states. */
  function openBlank(name: string) {
    return open((v) => v.openBlank(name), name);
  }

  /* Opens what came to this window, one after the other. */
  async function receive(arrivals: platform.Arrival[]) {
    for (const arrival of arrivals) {
      if (arrival.type === 'moved') await takeMoved(arrival.document);
      else await openFile(arrival.path);
    }
  }

  /* The menu bar. What is not here is for the document in front. */
  void platform.setMenuCheck('darken', darkenDocuments.get());
  function menu(id: string) {
    if (id.startsWith('new-') && id !== 'new-window') return void openBlank(`Untitled.${id.slice(4)}`);
    switch (id) {
      case 'new-window':
        return void platform.openWindow();
      case 'open':
        return void home.pick();
      case 'close-document':
        // On the start screen: back to the documents, or the window goes.
        if (active) void close(active);
        else if (docs.length) show(lately([]));
        else void platform.closeWindow();
        return;
      case 'close-window':
        return void platform.closeWindow();
      case 'next-tab':
        return next(1);
      case 'previous-tab':
        return next(-1);
      case 'move-tab':
        if (active) void moveOut(active);
        return;
      case 'darken': {
        // The check item toggles itself. The windows share the setting, so
        // another one can have changed it.
        const darken = !darkenDocuments.get();
        darkenDocuments.set(darken);
        void platform.setMenuCheck('darken', darken);
        for (const doc of docs) doc.viewer.setDarken(darken);
        return;
      }
      default:
        active?.viewer.menu(id);
    }
  }
  void platform.onMenu(menu);

  void platform.onDragDrop({
    enter: () => home.highlight(true),
    leave: () => home.highlight(false),
    drop: (paths) => void receive(paths.map((path) => ({ type: 'file', path }))),
  });

  let closing = false;
  void platform.onCloseRequested(async () => {
    if (closing) return false;
    closing = true;
    let goes = false;
    try {
      // The questions can wait long, so what there is goes first.
      for (const doc of docs) doc.viewer.leave();
      // All are asked before the first discarded one loses its checkpoint. One
      // that was asked takes no input any more. A file can still open meanwhile.
      const asked = new Set<Doc>();
      for (let doc; (doc = docs.find((d) => !asked.has(d))); asked.add(doc)) {
        if (!(await mayGo(doc))) return false;
      }
      await Promise.all(docs.map((doc) => doc.viewer.forget()));
      goes = true;
    } finally {
      closing = false;
      if (!goes) for (const doc of docs) doc.viewer.stay();
    }
    return goes;
  });
  void platform.onFocus((focused) => {
    if (!focused) for (const doc of docs) doc.viewer.leave();
  });

  WIDE.addEventListener('change', paint);
  tabBar.onResize(() => {
    list.close();
    tabBar.paint();
  });
  paint();

  return { receive, menu };
}
