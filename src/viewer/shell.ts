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
import * as platform from '../platform';
import { darkenDocuments } from '../preferences';
import { icon } from './icons';
import type { Moved } from './leaving';
import { toneOf } from './markup';
import type { Viewer } from './viewer';

/** Room for tabs and for two documents beside each other. */
const WIDE = window.matchMedia('(min-width: 800px)');
const TAB = 120;
/** How far from the bar a tab is dropped to become a window. */
const OUT = 40;

const APP_NAME = 'OpenDocument Reader';

/* A "path" that hands a document to a new window. No file path starts with it. */
const MOVED_PREFIX = 'odr-moved:';

interface Doc {
  root: HTMLElement;
  viewer: Viewer;
  name: string;
  path: string | null;
  dirty: boolean;
  seen: number;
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

/** What the start screen does with a document. */
export interface Elsewhere {
  /** Opens it in a pane of its own. A `path` that is open already shows. */
  open(job: Job, name: string, path?: string): Promise<void>;
  /** Opens a checkpoint, in the tab of its file where that is open. */
  restore(kept: platform.Checkpoint): Promise<void>;
}

export interface ShellOptions {
  stage: HTMLElement;
  /** The viewer of the start screen; what it opens goes to `elsewhere`. */
  home(root: HTMLElement, elsewhere: Elsewhere): Viewer;
  mount(root: HTMLElement, pane: PaneEvents): Viewer;
}

const ROUND =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-outline transition-colors hover:bg-surface aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const el = document.createElement(tag);
  el.className = className;
  if (el instanceof HTMLButtonElement) el.type = 'button';
  return el;
}

function iconButton(name: 'close' | 'plus' | 'split', label: string, className: string) {
  const button = element('button', className);
  button.innerHTML = icon(name);
  button.title = button.ariaLabel = label;
  return button;
}

function ago(time: number) {
  const minutes = Math.round((time - Date.now()) / 60_000);
  if (minutes > -1) return 'just now';
  const say = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  return minutes > -60 ? say.format(minutes, 'minute') : say.format(Math.round(minutes / 60), 'hour');
}

export function startShell({ stage, home: mountHome, mount }: ShellOptions) {
  const homeRoot = element('div', '');
  stage.append(homeRoot);
  const docs: Doc[] = [];
  /** The document last touched; null while the start screen shows. */
  let active: Doc | null = null;
  /** The left and the right document, while two show. */
  let pair: [Doc, Doc] | null = null;
  const inPair = (doc: Doc | null) => pair !== null && doc !== null && pair.includes(doc);
  const two = () => WIDE.matches && inPair(active);

  /* What stands where the name was. */
  const bar = element('div', 'flex min-w-0 flex-1 items-center justify-end gap-1');
  const tabs = element('div', 'flex min-w-0 flex-1 items-center gap-1 overflow-hidden');
  tabs.setAttribute('role', 'tablist');
  tabs.ariaLabel = 'Open documents';
  const count = element(
    'button',
    'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border border-outline px-1.5 text-xs font-semibold tabular-nums transition-colors hover:bg-surface aria-expanded:bg-surface',
  );
  count.title = 'Open documents';
  count.setAttribute('aria-haspopup', 'dialog');
  const splitBtn = iconButton('split', 'Side by side', ROUND);
  const addBtn = iconButton('plus', 'Open another file', ROUND);
  // Room to drag the window by, however many tabs there are.
  const grab = element('span', 'w-8 shrink-0 self-stretch');
  bar.append(tabs, grab, count, splitBtn, addBtn);

  const list = element(
    'div',
    'fixed z-50 max-h-[70dvh] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-outline-variant bg-surface p-1.5 shadow-lg',
  );
  list.hidden = true;
  list.setAttribute('role', 'dialog');
  list.ariaLabel = 'Open documents';
  document.body.append(list);

  const home = mountHome(homeRoot, { open, restore });

  function dot() {
    const el = element('span', 'h-2 w-2 shrink-0 rounded-full bg-primary');
    el.setAttribute('role', 'img');
    el.title = el.ariaLabel = 'Unsaved changes';
    return el;
  }

  function closer(doc: Doc, className: string) {
    const button = iconButton('close', `Close: ${doc.name}`, className);
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      void close(doc);
    });
    return button;
  }

  function tabOf(doc: Doc) {
    const on = doc === active;
    const tab = element(
      'div',
      `group relative flex h-7 min-w-0 max-w-56 flex-1 items-center overflow-hidden rounded-lg transition-colors ${on ? 'bg-surface' : inPair(doc) && two() ? 'bg-surface/60' : 'hover:bg-surface/60'}`,
    );
    const band = element('span', `absolute inset-x-0 top-0 h-0.5 bg-current ${toneOf(doc.name)}`);
    const button = element('button', 'flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 pr-1 text-left text-sm font-medium');
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(on));
    button.title = doc.path ?? doc.name;
    const name = element('span', 'min-w-0 truncate');
    name.textContent = doc.name;
    button.append(name);
    if (doc.dirty) button.append(dot());
    button.addEventListener('click', () => show(doc));
    letDrag(button, doc);
    tab.addEventListener('auxclick', (e) => {
      if (e.button === 1) void close(doc);
    });
    const cross = closer(
      doc,
      `mr-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition ${on ? 'hover:bg-surface-container' : 'absolute right-0 bg-surface opacity-0 focus-visible:opacity-100 group-hover:opacity-100'}`,
    );
    tab.append(band, button, cross);
    return tab;
  }

  /* A tab dropped away from the bar becomes a window. The name follows the
     pointer once a drop there would do so. */
  function letDrag(button: HTMLButtonElement, doc: Doc) {
    let ghost: HTMLElement | null = null;
    const isOut = (e: PointerEvent) =>
      e.clientY > bar.getBoundingClientRect().bottom + OUT ||
      e.clientY < -OUT ||
      e.clientX < -OUT ||
      e.clientX > window.innerWidth + OUT;
    const end = () => {
      ghost?.remove();
      ghost = null;
    };
    button.addEventListener('pointerdown', (e) => {
      if (e.button === 0) button.setPointerCapture(e.pointerId);
    });
    button.addEventListener('pointermove', (e) => {
      if (!button.hasPointerCapture(e.pointerId)) return;
      if (!isOut(e)) return end();
      if (!ghost) {
        ghost = element(
          'div',
          'pointer-events-none fixed z-50 max-w-56 truncate rounded-lg border border-outline-variant bg-surface px-3 py-1.5 text-sm font-medium shadow-lg',
        );
        ghost.textContent = doc.name;
        document.body.append(ghost);
      }
      ghost.style.left = `${e.clientX + 8}px`;
      ghost.style.top = `${e.clientY + 8}px`;
    });
    button.addEventListener('pointerup', (e) => {
      const out = button.hasPointerCapture(e.pointerId) && isOut(e);
      end();
      if (out) void moveOut(doc, [e.screenX - 100, e.screenY - 20]);
    });
    button.addEventListener('lostpointercapture', end);
  }

  /* New tabs under a pressed pointer would take the click, or the tab that is
     dragged, away. So they wait until it is up. */
  let pressed = false;
  let waiting = false;
  tabs.addEventListener('pointerdown', () => (pressed = true));
  const up = () => {
    if (!pressed) return;
    // The click comes after it.
    window.setTimeout(() => {
      pressed = false;
      if (waiting) paintTabs();
    });
  };
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, up);
  window.addEventListener('pointermove', (e) => {
    if (!e.buttons) up();
  });

  function paintTabs() {
    waiting = pressed;
    if (pressed) return;
    const many = docs.length > (active ? 1 : 0);
    const wide = WIDE.matches;
    tabs.hidden = grab.hidden = !(wide && many);
    splitBtn.hidden = !(wide && active && docs.length > 1);
    splitBtn.setAttribute('aria-pressed', String(two()));
    // A narrow bar has room for one of the two, and the list opens files too.
    addBtn.hidden = !active || (!wide && docs.length > 1);
    count.textContent = String(docs.length);
    count.hidden = !many;
    if (tabs.hidden) {
      tabs.replaceChildren();
      return;
    }
    const focused = tabs.contains(document.activeElement);
    const room = () => Math.max(1, Math.floor((tabs.clientWidth + 4) / (TAB + 4)));
    count.hidden = docs.length <= room();
    const fits = room();
    const some = docs.slice(0, fits);
    if (active && !some.includes(active)) some[some.length - 1] = active;
    tabs.replaceChildren(...some.map(tabOf));
    if (focused) tabs.querySelector<HTMLElement>('[aria-selected=true]')?.focus();
  }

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
    // The bar loses the focus as it moves, and the tabs as they are made again.
    const focused = bar.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const opened = root.querySelector('[data-viewer-open]:not([hidden])') !== null;
    const at = root.querySelector(opened ? '[data-viewer-tabs]' : '[data-shell-tabs]');
    if (at && bar.parentElement !== at) at.append(bar);
    paintTabs();
    if (focused && !bar.contains(document.activeElement)) {
      const tab = tabs.querySelector<HTMLElement>('[aria-selected=true], [role=tab]');
      const gone = tabs.contains(focused) || !bar.contains(focused) || focused.hidden;
      (gone ? (tab ?? count) : focused).focus();
    }
    paintTitle();
  }

  /** Brings a document to the front, in the half last touched where two show. */
  function show(doc: Doc | null) {
    if (doc && !docs.includes(doc)) return;
    showList(false);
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
    const listed = !list.hidden;
    if (doc === active) {
      active = null;
      show((paired && rest) || lately([]));
    } else {
      paint();
    }
    doc.viewer.dispose();
    doc.root.remove();
    tell();
    if (listed) showList(docs.length > 0);
  }

  /* The document goes to a window of its own, with its changes and its place. */
  async function moveOut(doc: Doc, at?: [number, number]) {
    if (docs.length < 2 && active) return;
    const moved = await doc.viewer.handOver();
    if (!moved) return show(doc);
    remove(doc);
    await told;
    try {
      await platform.openWindows([MOVED_PREFIX + JSON.stringify(moved)], at);
    } catch (e) {
      console.warn(e);
      await takeMoved(moved);
    }
  }

  async function takeMoved(moved: Moved) {
    if (moved.kept) {
      const kept = (await platform.checkpoints()).find((c) => c.id === moved.kept);
      if (kept) await restore(kept);
    } else if (moved.path) {
      const { path, position } = moved;
      await open((v) => v.openPath(path, position), platform.baseName(path), path);
    } else {
      await open((v) => v.openBlank(moved.name), moved.name);
    }
  }

  splitBtn.addEventListener('click', () => {
    if (two()) pair = null;
    else {
      const other = lately([active]);
      if (!active || !other) return;
      pair = docs.indexOf(active) < docs.indexOf(other) ? [active, other] : [other, active];
    }
    paint();
  });
  addBtn.addEventListener('click', () => show(null));

  function rowOf(doc: Doc) {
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
    if (doc.dirty) button.append(dot());
    if (doc === active) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => show(doc));
    row.append(
      button,
      closer(doc, 'mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface'),
    );
    return row;
  }

  function showList(on: boolean) {
    const focused = list.contains(document.activeElement);
    list.hidden = !on;
    count.setAttribute('aria-expanded', String(on));
    if (!on) {
      if (focused) count.focus();
      return;
    }
    const title = element('p', 'px-2 pb-1 pt-1.5 text-xs font-medium text-on-surface-variant');
    title.textContent = 'Open documents';
    const add = element(
      'button',
      'mt-1 flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left text-sm font-medium transition-colors hover:bg-surface-container',
    );
    add.innerHTML = icon('plus');
    add.append('Open a file');
    add.addEventListener('click', () => {
      showList(false);
      home.pick();
    });
    // The one shown, then the last seen. The tabs keep the order they opened in.
    const seen = (doc: Doc) => (doc === active ? Infinity : doc.seen);
    const rows = [...docs].sort((a, b) => seen(b) - seen(a) || 0);
    list.replaceChildren(title, ...rows.map(rowOf), add);
    const box = count.getBoundingClientRect();
    list.style.top = `${box.bottom + 6}px`;
    list.style.left = `${Math.max(8, Math.min(box.right - list.offsetWidth, window.innerWidth - list.offsetWidth - 8))}px`;
    list.querySelector('button')?.focus();
  }

  count.addEventListener('click', () => showList(list.hidden === true));
  document.addEventListener('mousedown', (e) => {
    const target = e.target as Node;
    if (!list.hidden && !list.contains(target) && !count.contains(target)) showList(false);
  });

  /* The next tab, and after the last the first. */
  function next(step: number) {
    if (!docs.length) return;
    const at = active ? docs.indexOf(active) + step : step > 0 ? 0 : -1;
    show(docs[(at + docs.length) % docs.length]);
    active?.viewer.focus();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !list.hidden) showList(false);
    if (e.key === 'Tab' && e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      next(e.shiftKey ? -1 : 1);
    }
  });

  /* A press on a half, outside of its document, which reports its own. */
  function touched(doc: Doc) {
    if (!list.hidden) showList(false);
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
     window comes to the front, and gets `hand` to open instead of the path. */
  async function findOpen(path: string, hand?: string) {
    await told;
    const has = await platform.findOpen(path, hand);
    if (has === '') return 'away';
    return (has !== null && docs.find((d) => d.path === has)) || null;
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
      const moved: Moved = { name: kept.name, kept: kept.id };
      const same = kept.path ? await findOpen(kept.path, MOVED_PREFIX + JSON.stringify(moved)) : null;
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
    const root = element('div', '');
    stage.append(root);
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
        paintTabs();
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
        const [here, elsewhere] = await platform.openAt(path);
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

  async function openPaths(paths: string[]) {
    for (const path of paths) {
      if (path.startsWith(MOVED_PREFIX)) await takeMoved(JSON.parse(path.slice(MOVED_PREFIX.length)));
      else await home.openPath(path);
    }
  }

  /* The menu bar. What is not here is for the document in front. */
  void platform.setMenuCheck('darken', darkenDocuments.get());
  void platform.onMenu((id) => {
    if (id.startsWith('new-') && id !== 'new-window') return void home.openBlank(`Untitled.${id.slice(4)}`);
    switch (id) {
      case 'new-window':
        return void platform.openWindows([]);
      case 'open':
        return home.pick();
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
  });

  void platform.onDragDrop({
    enter: () => home.highlight(true),
    leave: () => home.highlight(false),
    drop: (paths) => void openPaths(paths),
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
  void platform.onLeave(() => {
    for (const doc of docs) doc.viewer.leave();
  });

  WIDE.addEventListener('change', paint);
  let width = 0;
  new ResizeObserver(() => {
    if (bar.clientWidth === width) return;
    width = bar.clientWidth;
    showList(false);
    paintTabs();
  }).observe(bar);
  paint();

  return {
    openPaths,
    /** Opens the file, then a second document, and gives what the viewers say. */
    async smoke(path: string, saveTo: string | null, password: string | null): Promise<string> {
      const report = await new Promise<string>((resolve, reject) => {
        const job = (v: Viewer) => v.smoke(path, saveTo, password).then(resolve, reject);
        open(job, platform.baseName(path), path).catch(reject);
      });
      const frame = docs[0].root.querySelector('iframe');
      await home.openBlank('Untitled.odt');
      for (let i = 0; i < 100 && !docs[1]?.root.querySelector('iframe'); ++i) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const second = docs[1]?.root.querySelector('iframe');
      show(docs[0]);
      if (!second || docs[0].root.querySelector('iframe') !== frame) throw new Error('two documents do not stay open');
      return `${report} documents=${docs.length}`;
    },
  };
}
