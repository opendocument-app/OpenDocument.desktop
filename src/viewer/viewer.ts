/*
  The viewer of one document, ported from the website (`src/scripts/viewer.ts`).

  The page of the document lives in a frame of its own; `document-frame.ts` has
  the talk with it. The engine holds the open document. An edit goes into it,
  and a save comes out of it.

  The differences from the website:
  - The engine is a `Backend`, and every call to it is async.
  - A save writes the file on disk. "Save As" picks a new path.
  - A spreadsheet shows one tab for each sheet, as on Android.
  - The landing panel lists the recent documents.
  - The menu and the window belong to `shell.ts`, which has a viewer for each
    document and one for the start screen.
*/
import type { Backend, OpenDocument, Recalculation, View } from '../core/backend';
import * as platform from '../platform';
import { darkenDocuments } from '../preferences';
import { clearRecents, forgetRecent, recentFiles, rememberRecent } from '../recents';
import { createAutosave } from './autosave';
import { makeCheckpoint } from './checkpoint';
import { controlsOf, keepFocus } from './controls';
import { createDocumentFrame } from './document-frame';
import { editHint, NO_OFFERS, type EditOffers } from './edit-offers';
import { createEditStrip } from './edit-strip';
import { paneMarkup, recentItem, toneOf } from './markup';
import type { Elsewhere, PaneEvents } from './shell';
import {
  detectType,
  extensionOf,
  isStill,
  NO_RIGHTS,
  openDocument,
  OpenError,
  openErrorOf,
  SHEET_CAPS,
  type Rights,
} from './open-document';
import { createParts } from './parts';
import { createSearch } from './search';
import { createSession, type Rendered, type Session, type Snapshot, type Source } from './session';
import { createSheetTabs } from './sheet-tabs';
import { createTextScale, keptTextScale } from './text-scale';

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_STEP = 1.25;

const DROP_ACTIVE = ['border-primary', 'bg-primary-container/30'];

const IDLE_TITLE = 'Start';
const IDLE_HINT = 'Make a new document, or open one. You can also drop a file anywhere in this window.';

/*
  What the window says when the page refuses an edit. The page reports a
  reason and an English message for a console. The host chooses the words.
*/
const REFUSALS: Record<string, string> = {
  formula: 'That cell holds a formula that is shared with other cells, so it stays as it is.',
  formulaInput: 'This page cannot take a formula; a number or some text it can.',
  formulaInvalid: 'That formula does not parse, so the cell keeps what it had.',
  array:
    'That cell is part of an array formula, so it stays as it is, and rows and columns cannot be added or removed through it.',
  rich: 'That cell holds more than plain text, so it stays as it is.',
  readOnly: 'This document cannot be edited.',
  unsupportedEdit: 'That kind of edit is not supported here.',
  range: 'Click into the text first, or select less: an edit cannot reach over a picture or a table.',
  outOfScope: 'That edit reaches past what this page offers.',
  sheetCut: 'That part of the sheet is past what the app shows, so it cannot be edited here.',
  lastPage: 'A presentation keeps at least one slide.',
};

/*
  An archive entry the listing carries inline, as a base64 `data:` url. The
  listing does so for an entry whose path has no place beside it, such as one
  that climbs out with `..`.
*/
function inlineEntry(url: string): Uint8Array {
  const match = /^data:[^,]*;base64,(.*)$/s.exec(url);
  if (!match) throw new Error('The entry is not readable.');
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; ++i) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/* The print window shows the markup as a top-level page. It needs no script:
   the print render lays out everything, and the scripts are the editor. */
function withoutScripts(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script')) s.remove();
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

const NOT_RESTORED = 'The unsaved changes could not be restored.';

/** How a file opens, beside its bytes. */
interface OpenHow {
  /** The password from an earlier open of the same file. */
  password?: string | null;
  /** The archives it comes from, the innermost last. */
  parents?: Source[];
  /** It is this checkpoint. */
  kept?: platform.Checkpoint;
  /** Where the reader was in it. */
  position?: unknown;
  /** The entry of an archive that takes the focus. */
  entry?: string;
}

/** What is true of the document on the screen, until the next one. */
interface PageState {
  /** What the engine allows, less what the page does not offer. */
  rights: Rights;
  offers: EditOffers;
  editing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** The names of the sheets. An edit can change them. */
  sheets: string[];
  /** What the page leaves out of each. */
  cuts: Rendered['cuts'];
  /** The sheet or slide it shows, from 0. */
  index: number;
  /** What a new page does once it is ready: it goes to the edit mode, to the
      place of the reader, and to an entry. */
  resume: { editing: boolean; position: unknown; entry: string | null };
}

const newState = (): PageState => ({
  rights: NO_RIGHTS,
  offers: NO_OFFERS,
  editing: false,
  canUndo: false,
  canRedo: false,
  sheets: [],
  cuts: new Map(),
  index: 0,
  resume: { editing: false, position: null, entry: null },
});

export interface ViewerOptions {
  root: HTMLElement;
  backend: Backend;
  /** A second engine, which makes the checkpoints. So one that fails takes
      nothing from the open document. */
  keeper: Backend;
  /** On the start screen: opens each document in a pane of its own. */
  elsewhere?: Elsewhere;
  /** What the viewer of a document tells the shell. */
  pane?: PaneEvents;
}

/** A document on its way to another window: a checkpoint, a file, or a blank one. */
export interface Moved {
  name: string;
  kept?: string;
  path?: string;
  position?: unknown;
}

export type Viewer = ReturnType<typeof mountViewer>;

export function mountViewer({ root, backend, keeper, elsewhere, pane }: ViewerOptions) {
  /** Ends what listens outside of the root, for a viewer that goes. */
  const life = new AbortController();
  const { signal } = life;
  root.innerHTML = paneMarkup();

  const { find, all } = controlsOf(root);

  const panel = find('panel');
  const home = find('home');
  const zone = find('zone');
  const spinner = find('spinner');
  const idleIcon = find('idle-icon');
  const status = find('status');
  const hint = find('hint');
  const actions = find('actions');
  const passwordForm = find<HTMLFormElement>('password');
  const passwordInput = find<HTMLInputElement>('password-input');
  const passwordCancelBtn = find<HTMLButtonElement>('password-cancel');
  const uploadIcon = find('icon-upload');
  const lockIcon = find('icon-lock');
  const pickBtn = find<HTMLButtonElement>('pick');
  const blankBtns = all<HTMLButtonElement>('blank');
  const recentsBox = find('recents');
  const recentsList = find('recents-list');
  const recentsClearBtn = find<HTMLButtonElement>('recents-clear');
  const result = find('result');
  const frameHost = find('frame-host');
  const filename = find('filename');
  const kindDot = find('kind');
  const upBtn = find<HTMLButtonElement>('up');
  const zoomBar = find('zoom');
  const zoomOutBtn = find<HTMLButtonElement>('zoom-out');
  const zoomInBtn = find<HTMLButtonElement>('zoom-in');
  const zoomLabel = find<HTMLButtonElement>('zoom-level');
  const cutNote = find('cut');
  const staleNote = find('stale');
  const alertNote = find('alert');
  const keptList = find('kept');
  const penBtn = find<HTMLButtonElement>('pen');
  const penIcon = find('pen-icon');
  const penDone = find('pen-done');
  const penEdit = find('pen-edit');
  const penMark = find('pen-mark');
  const saveBtn = find<HTMLButtonElement>('save');
  const printBtn = find<HTMLButtonElement>('print');
  const presentBtn = find<HTMLButtonElement>('present');
  const presentStopBtn = find<HTMLButtonElement>('present-stop');
  const history = find('history');
  /* In the bar in a narrow window, at the end of the strip in a wide one. */
  const undoBtns = all<HTMLButtonElement>('undo');
  const redoBtns = all<HTMLButtonElement>('redo');
  const openOnly = all('open');

  /** The open document. Null until it is on its way to the screen. */
  let session: Session | null = null;
  let state = newState();
  /** The archives the document was opened from, the innermost last. */
  let parents: Source[] = [];
  /** True while an entry of the archive is read or saved. */
  let readingEntry = false;
  /** Ends an open that another one or a close overtakes. */
  let opening = new AbortController();
  /** True from the start of an open until the document shows. */
  let busy = false;
  let currentZoom = 1;
  /** A slide show runs. */
  let presenting = false;

  let passwordAnswer: ((password: string) => void) | null = null;
  /** The checkpoint that this document is, from the start of its restore. */
  let keptId: string | null = null;
  /** It is on its way to the screen. */
  let restoring = false;
  /** It is on its way to another window. */
  let moving = false;
  /** The user let the changes go, and the document is about to close. */
  let discarded = false;
  const isDirty = () => session?.changes.dirty() ?? false;
  const canChange = () => state.rights.edit || state.rights.mark;
  /** False for a document beside or behind the one in use: it must not take the focus. */
  const inFront = () => pane?.isActive() !== false;

  const frame = createDocumentFrame(frameHost, signal, {
    renderer: onRendererEvent,
    taken(log) {
      session?.changes.take(log);
      paintChrome();
    },
    focus: () => pane?.onTouch(),
    press() {
      pane?.onTouch();
      closePopups();
      parts.hideMenu();
    },
    escape: closeTopmost,
    find: () => search.open(),
    next: (step) => pane?.onNext(step),
    table: (inside) => strip.showInTable(inside),
    link: platform.openLink,
    entry(path, save, name) {
      if (session?.opened.archive) void openEntry(path, save, name);
    },
  });
  const { call, ask, inTurn } = frame;

  const search = createSearch(root, frame);
  const textScale = createTextScale(root, signal, (scale) => call('setTextScale', scale));
  const strip = createEditStrip(root, signal, {
    frame,
    focusPage() {
      if (inFront()) frame.focus();
    },
    say: (message) => showAlert(message, 'warn'),
  });

  const sheetTabs = createSheetTabs(root, signal, {
    turnTo: turnToSheet,
    select(index) {
      turnToSheet(index);
      state.index = index;
      showSheetCut();
      paintSheetTabs();
    },
    insert: () => call('editing.insertSheet', {}),
    move: (step) => inTurn(() => moveSheet(step)),
    remove: () => call('editing.removeSheet', {}),
  });

  const parts = createParts(root, signal, {
    document: () => ({
      kind: session?.opened.parts ?? null,
      editing: state.editing,
      changeable: canChangeParts(),
      arrangeable: state.rights.arrange,
      markable: state.rights.mark,
      sheetNames: state.sheets,
      current: state.index,
    }),
    page: frame,
    decode: async (options, edited) => session?.decode(backend, options, edited) ?? null,
    setCurrent(index) {
      state.index = index;
    },
    slideLayout: strip.slideLayout,
    inTurn,
    say: (message) => showAlert(message, 'warn'),
  });

  function showName({ name, path }: Source) {
    filename.textContent = name;
    kindDot.className = `${kindDot.dataset.viewerKind} ${toneOf(name)}`;
    // An entry stands for its archive.
    pane?.onDocument({ name, path: path ?? parents[0]?.path ?? null });
  }

  function showResult(on: boolean) {
    panel.hidden = on;
    home.hidden = on;
    result.hidden = !on;
    for (const el of openOnly) el.hidden = !on;
    pane?.onShown();
    if (!on && !pane) paintRecents();
  }

  /** What the panel said, in order. The smoke mode reports it on a failure. */
  const trail: string[] = [];

  /* The message can paint before the engine starts a long call. */
  function setBusy(message: string) {
    trail.push(message);
    passwordForm.hidden = true;
    spinner.hidden = false;
    idleIcon.hidden = true;
    actions.hidden = true;
    hint.hidden = true;
    status.textContent = message;
    status.classList.remove('text-red-600', 'dark:text-red-400');
    return nextFrame();
  }

  function setIdle(message: string, detail: string, isError = false) {
    trail.push(`${message} (${detail})`);
    passwordForm.hidden = true;
    uploadIcon.hidden = false;
    lockIcon.hidden = true;
    spinner.hidden = true;
    idleIcon.hidden = !isError;
    actions.hidden = false;
    hint.hidden = false;
    status.textContent = message;
    hint.textContent = detail;
    status.classList.toggle('text-red-600', isError);
    status.classList.toggle('dark:text-red-400', isError);
    if (pane) return;
    paintRecents();
    void paintKept();
  }

  function paintRecents() {
    const list = recentFiles();
    recentsBox.hidden = list.length === 0;
    recentsList.replaceChildren();
    for (const r of list) {
      const holder = document.createElement('template');
      holder.innerHTML = recentItem().trim();
      const item = holder.content.firstElementChild as HTMLElement;
      const badge = item.querySelector('[data-viewer-recent-badge]')!;
      const dot = r.name.lastIndexOf('.');
      badge.textContent = dot < 0 ? '' : r.name.slice(dot + 1, dot + 5);
      badge.classList.add(toneOf(r.name));
      item.querySelector('[data-viewer-recent-name]')!.textContent = r.name;
      item.querySelector('[data-viewer-recent-path]')!.textContent = platform.dirName(r.path);
      item.title = r.path;
      item.querySelector('[data-viewer-recent-open]')!.addEventListener('click', () => void openPath(r.path));
      item.querySelector('[data-viewer-recent-forget]')!.addEventListener('click', () => {
        forgetRecent(r.path);
        paintRecents();
      });
      recentsList.append(item);
    }
  }

  /* Resolves once what changed is painted. */
  const nextFrame = () =>
    new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      requestAnimationFrame(() => requestAnimationFrame(finish));
      setTimeout(finish, 50);
    });

  /* Fails where the open that asks is overtaken. */
  function askPassword(name: string, wrong: boolean, signal: AbortSignal): Promise<string> {
    // An archive entry asks while the archive's result is still up.
    showResult(false);
    spinner.hidden = true;
    idleIcon.hidden = false;
    actions.hidden = true;
    hint.hidden = false;
    status.textContent = wrong ? 'That password is not correct' : `${name} is password-protected`;
    hint.textContent = wrong
      ? `Type the password of ${name} again.`
      : 'Type its password. The document is decrypted on this computer.';
    status.classList.toggle('text-red-600', wrong);
    status.classList.toggle('dark:text-red-400', wrong);
    uploadIcon.hidden = true;
    lockIcon.hidden = false;
    passwordForm.hidden = false;
    passwordInput.value = '';
    if (inFront()) passwordInput.focus();
    return new Promise((resolve, reject) => {
      passwordAnswer = resolve;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }

  function showCut(cut: View['sheetCut']) {
    if (!cut) {
      cutNote.hidden = true;
      return;
    }
    const n = (value: number) => value.toLocaleString();
    const parts: string[] = [];
    if (cut.renderedRows < cut.contentRows) parts.push(`the first ${n(cut.renderedRows)} of ${n(cut.contentRows)} rows`);
    if (cut.renderedColumns < cut.contentColumns)
      parts.push(`the first ${n(cut.renderedColumns)} of ${n(cut.contentColumns)} columns`);
    if (!parts.length) {
      cutNote.hidden = true;
      return;
    }
    cutNote.textContent = `This sheet is too large to show completely. The app shows ${parts.join(' and ')}. The rest stays in the file.`;
    cutNote.hidden = false;
  }

  /* The note is for the sheet shown. A csv has no sheets, so it has the one of
     the document. */
  function showSheetCut() {
    showCut(state.cuts.get(state.sheets.length ? state.sheets[state.index] : ''));
  }

  const ALERT_TONES = {
    error: ['bg-red-50', 'text-red-700', 'dark:bg-red-950/40', 'dark:text-red-300'],
    warn: ['bg-amber-50', 'text-amber-800', 'dark:bg-amber-950/40', 'dark:text-amber-200'],
  };
  let alertTimer: number | undefined;
  /** The alert is the one about changes that are not kept. */
  let saysNotKept = false;
  type Action = [label: string, run: () => void];
  function actionButton([label, run]: Action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mr-3 font-semibold underline underline-offset-2 hover:no-underline';
    button.textContent = label;
    button.addEventListener('click', run);
    return button;
  }
  /* An alert with a choice in it stays until the choice is made. */
  function showAlert(message: string | null, tone: keyof typeof ALERT_TONES = 'error', choices: Action[] = []) {
    window.clearTimeout(alertTimer);
    saysNotKept = false;
    alertNote.textContent = message ?? '';
    if (choices.length) alertNote.append(' ', ...choices.map(actionButton));
    alertNote.hidden = !message;
    for (const t of Object.values(ALERT_TONES)) alertNote.classList.remove(...t);
    if (message) alertNote.classList.add(...ALERT_TONES[tone]);
    if (message && tone === 'warn' && !choices.length) alertTimer = window.setTimeout(() => showAlert(null), 6000);
    // Its bar does not show now.
    if (message && tone === 'error' && !inFront()) pane?.onAlert(message);
  }

  function showRefused() {
    if (session?.changes.hasRefused()) showAlert('Some of your changes could not be saved and were taken back.');
    session?.changes.tellRefused();
  }
  function showStale(count: number) {
    if (!count) {
      staleNote.hidden = true;
      return;
    }
    staleNote.textContent = `${count} formula ${count === 1 ? 'cell shows a result' : 'cells show results'} that the app could not compute after your edit. A save computes ${count === 1 ? 'it' : 'them'} again.`;
    staleNote.hidden = false;
  }

  function onStale(count: number) {
    if (count) session?.changes.reportStale();
    showStale(count);
  }

  function showUncomputed(recalc: Recalculation | null) {
    const count = (recalc?.unevaluated?.length ?? 0) + (recalc?.circular?.length ?? 0);
    if (!count) return;
    staleNote.textContent = `${count} formula ${count === 1 ? 'cell' : 'cells'} could not be computed here. A spreadsheet app computes ${count === 1 ? 'it' : 'them'} when it opens the saved file.`;
    staleNote.hidden = false;
  }

  let saidDirty = false;
  function paintChrome() {
    const { editing, rights, canUndo, canRedo } = state;
    const dirty = isDirty();
    // A document that was never saved has no file yet, so its first save is a
    // "Save As". That works also without changes.
    const unsaved = dirty || session?.source().path === null;
    if (dirty !== saidDirty) {
      saidDirty = !saidDirty;
      pane?.onDirty(saidDirty);
    }
    paintPen();
    saveBtn.hidden = !(canChange() && (editing || unsaved));
    saveBtn.disabled = !unsaved;

    presentBtn.hidden = !rights.present;
    // A narrow bar has no room for them beside undo and redo, nor for Print
    // beside Save.
    presentBtn.classList.toggle('max-sm:hidden', editing);
    textScale.setCompact(editing);
    printBtn.classList.toggle('max-sm:hidden', !saveBtn.hidden);

    history.hidden = !editing;
    for (const b of undoBtns) b.disabled = !canUndo;
    for (const b of redoBtns) b.disabled = !canRedo;
    paintSheetTabs();
    parts.paint();
    // Last, as it lays out what the others show in it.
    strip.paint(editing);
  }

  /* The button of the edit mode. */
  function paintPen() {
    const { editing, rights, offers } = state;
    penBtn.hidden = !canChange();
    penEdit.hidden = rights.mark;
    penMark.hidden = !rights.mark;
    const mark = rights.arrange ? 'Mark up this PDF, or change its pages' : 'Mark up this PDF';
    const label = editing ? 'Done' : rights.mark ? mark : 'Edit this document';
    // what to do with the page, where the strip has no room to say it
    penBtn.title = editing ? `${label}. ${editHint(offers)}` : label;
    penBtn.setAttribute('aria-label', label);
    penBtn.setAttribute('aria-pressed', String(editing));
    penIcon.classList.toggle('sm:hidden', editing);
    penDone.hidden = !editing;
    for (const c of ['sm:px-3', 'bg-primary', 'text-on-primary', 'border-transparent']) penBtn.classList.toggle(c, editing);
    for (const c of ['border-outline', 'hover:bg-surface']) penBtn.classList.toggle(c, !editing);
  }

  /** The page adds, removes and moves sheets: a workbook, no csv. */
  const takesSheets = () => state.offers.calls.includes('insertSheet');

  function paintSheetTabs() {
    const { offers, sheets, index, editing } = state;
    sheetTabs.paint(offers.sheet ? { names: sheets, current: index, changeable: editing && takesSheets() } : null);
  }

  /* A cell still open is taken first: its editor would stay over the other sheet. */
  function turnToSheet(index: number) {
    frame.closeCell();
    call('setPage', index);
  }

  function setMode(on: boolean) {
    showAlert(null);
    if (state.rights.mark) {
      state.editing = on;
      if (!on) strip.disarmMarks();
      paintChrome();
    } else if (state.rights.edit) {
      call(on ? 'editing.enable' : 'editing.disable');
      // A sheet computes its formula cells in the page. The module loads now,
      // so that the first edit does not wait for it.
      if (on && state.offers.sheet) call('editing.loadFormulas');
    }
    if (on && inFront()) frame.focus();
  }

  /*
    The slide show is the page's: it fits a slide to the frame and steps it.
    Here the frame gets the whole window, and the whole screen where the web
    view gives it.
  */
  const PRESENTING = ['!fixed', '!inset-0', '!h-auto', '!w-auto', 'z-50'];

  function present(on: boolean) {
    if (!on) {
      call('presentation.stop');
      return;
    }
    // From the slide the edits act on, which need not be the top one in view.
    const stays = frame.watch();
    const from = state.editing ? ask('editing.currentSlide').catch(() => null) : Promise.resolve(null);
    void from.then((slide) => {
      if (!stays()) return;
      if (typeof slide === 'number') call('presentation.start', slide);
      else call('presentation.start');
    });
    void frameHost.requestFullscreen?.().catch(() => {});
    frame.focus();
  }

  function paintPresenting(on: boolean) {
    presenting = on;
    for (const c of PRESENTING) frameHost.classList.toggle(c, on);
    presentStopBtn.hidden = !on;
    if (!on && document.fullscreenElement === frameHost) void document.exitFullscreen().catch(() => {});
  }

  /* One save or print after the other: each starts with what the engine has. */
  let last: Promise<unknown> = Promise.resolve();
  function alone<T>(job: () => Promise<T> | undefined): Promise<T | undefined> {
    const next = last.then(job);
    last = next.catch(() => {});
    return next;
  }

  /* The bytes of the document with every change of the page. */
  const collect = (from: Session) => from.collect(state.rights.mark, state.offers.sheet);

  /*
    Writes the document to its file, or to a new file for "Save As" and for a
    document that was never saved. The file keeps the format it was opened
    as, so "Save As" offers only that extension.

    A sheet is recalculated before the save. If that changed cells the page
    does not show anew, the workbook renders again, so the page shows what the
    file holds. True where the file has it all.

    A file that another program changed is not overwritten, unless "Save As"
    picked it.
  */
  async function saveDocument(as = false): Promise<boolean> {
    const mine = session;
    if (!mine || !canChange()) return false;
    showAlert(null);
    let picked: string | null = null;
    const { name, path } = mine.source();
    if (as || !path) {
      picked = await platform.pickSaveTarget(path ?? name, extensionOf(name));
      if (!picked || session !== mine) return false;
      if (await pane?.isOpen(picked)) {
        showAlert(`${platform.baseName(picked)} is open too. Close it first, or pick another name.`);
        return false;
      }
    }
    const save = async () => {
      // The save before this one can have changed the path.
      const target = picked ?? mine.source().path;
      if (session !== mine || !target) return false;
      if (!picked && (await fileChanged(mine, target))) {
        if (session === mine) leaveFile(mine);
        return false;
      }
      return session === mine && writeTo(mine, target);
    };
    return (await alone(save)) ?? false;
  }

  async function writeTo(mine: Session, target: string): Promise<boolean> {
    const { changes } = mine;
    saveBtn.disabled = true;
    await nextFrame();
    try {
      const { bytes, recalc, written } = await collect(mine);
      await platform.writeFile(target, bytes);
      if (session !== mine) return false;
      mine.savedAs(bytes, platform.baseName(target), target);
      rememberRecent(target);
      showName(mine.source());
      written();
      // The file has the changes, so the checkpoint goes. What was typed while
      // the file was written starts the next one.
      autosave.forget();
      if (changes.dirty()) keepSoon();
      const now = await platform.fileOrigin(target);
      if (session !== mine) return false;
      mine.setOrigin(now);
      if (!state.rights.mark) {
        // The file is written: a render that fails leaves the old page.
        if (changes.isBehind()) await renderAgain().catch((e) => console.warn(e));
        showUncomputed(recalc);
        // else the new page says it, once it is ready
        if (changes.isBehind()) showRefused();
      }
      return true;
    } catch (e: any) {
      if (session !== mine) return false;
      const detail = e?.message || e?.name || String(e) || 'Unknown error.';
      showAlert(`${mine.source().name} could not be saved: ${detail} Your changes are still here.`);
      return false;
    } finally {
      paintChrome();
    }
  }

  /*
    Checkpoints of unsaved changes go to the data directory of the app. The
    user's file is written by a save alone.
  */
  const at = (time: number) =>
    new Date(time).toLocaleString(undefined, {
      timeStyle: 'short',
      ...(new Date(time).toDateString() === new Date().toDateString() ? {} : { dateStyle: 'medium' }),
    });
  /** The last checkpoint asked to go. A window that closes waits for it. */
  let dropping: Promise<unknown> = Promise.resolve();
  const drop = (id: string) => (dropping = platform.dropCheckpoint(id).catch((e) => console.warn(e)));

  const snapshot = async () => (await session?.snapshot(state.rights.mark)) ?? null;

  /** False where the engine refused some of the changes. */
  async function keepSnapshot(id: string, { content, about }: Snapshot, time: number) {
    const { bytes, whole } = await makeCheckpoint(keeper, content);
    await platform.keepCheckpoint({ ...about, id, time }, bytes);
    return whole;
  }

  const autosave = createAutosave({
    busy: () => frame.isBusy().catch(() => true),
    read: snapshot,
    keep: keepSnapshot,
    drop,
    hold(id) {
      void platform.holdCheckpoint(id);
      return () => void platform.freeCheckpoint(id);
    },
    failed(since) {
      showAlert(`Changes since ${at(since)} could not be kept. Save a copy now.`, 'error', [
        ['Save a copy', () => void saveDocument(true)],
      ]);
      saysNotKept = true;
    },
    works() {
      if (saysNotKept) showAlert(null);
    },
  });

  function keepSoon() {
    if (isDirty()) autosave.changed();
    else autosave.forget();
  }

  /* Opens a checkpoint as the document: not saved yet, and a save goes to the
     original. If the original changed since, a save asks for another place. */
  async function restore(kept: platform.Checkpoint): Promise<void> {
    if (elsewhere) return elsewhere.restore(kept);
    if (keptId === kept.id || !(await mayGo())) return;
    keptId = kept.id;
    /* A tab without a document goes, and one that has one stays as it is. */
    const stop = (message: string | null) => {
      keptId = null;
      stay();
      if (session) showAlert(message);
      else return failed(message ?? '', '');
    };
    const { signal: current } = opening;
    // Another window can have it, since the list was painted.
    if (!(await platform.holdCheckpoint(kept.id))) return stop(null);
    let bytes: Uint8Array;
    try {
      bytes = await platform.checkpointBytes(kept.id);
    } catch (e) {
      console.warn(e);
      void platform.freeCheckpoint(kept.id);
      return stop(NOT_RESTORED);
    }
    const now = kept.path ? await platform.fileOrigin(kept.path) : null;
    // Closed meanwhile.
    if (current.aborted) return void platform.freeCheckpoint(kept.id);
    const changed = now !== null && !sameOrigin(kept.origin, now);
    // Without its original, a save asks for a place too.
    const path = changed || !now ? null : kept.path;
    await open({ bytes, name: kept.name, path, origin: kept.origin }, { kept, position: kept.position });
    if (changed && session && isDirty()) sayChanged(session);
  }

  /** Whether the file is another one than was opened or last saved. */
  async function fileChanged(mine: Session, path: string) {
    const now = await platform.fileOrigin(path);
    const known = mine.source().origin ?? null;
    return now !== null && known !== null && !sameOrigin(known, now);
  }

  /* The file belongs to another program now, so a save asks for a place. */
  function leaveFile(mine: Session) {
    mine.leaveFile();
    showName(mine.source());
    paintChrome();
    sayChanged(mine);
  }

  const sameOrigin = (a: platform.Origin | null, b: platform.Origin | null) =>
    a?.size === b?.size && a?.modified === b?.modified;

  /* The checkpoints on the start screen. */
  async function paintKept() {
    const list = await platform.checkpoints().catch(() => []);
    keptList.hidden = !list.length;
    keptList.replaceChildren(
      ...list.map((kept) => {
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
        when.textContent = `Unsaved changes from ${at(kept.time)} were kept.`;
        text.append(name, when);
        row.append(
          text,
          actionButton(['Restore', () => void restore(kept)]),
          actionButton(['Discard', () => void platform.discardCheckpoint(kept.id).then(paintKept)]),
        );
        return row;
      }),
    );
  }

  /* The file that just opened has a checkpoint. */
  async function offerKept(path: string) {
    const mine = session;
    const kept = (await platform.checkpoints().catch(() => [])).find((c) => c.path === path);
    if (!kept || session !== mine || isDirty()) return;
    showAlert(`Unsaved changes from ${at(kept.time)} were kept.`, 'warn', [
      ['Restore', () => void restore(kept)],
      [
        'Discard',
        () => {
          void platform.discardCheckpoint(kept.id);
          showAlert(null);
        },
      ],
    ]);
  }

  /*
    True if the document may go: it has no changes, or a question saved them or
    let them go. It takes no input from then on, until `stay`.
  */
  async function mayGo(): Promise<boolean> {
    if (moving) return false;
    const mine = session;
    if (!mine) return true;
    // What was typed while a save ran is asked about again.
    while (isDirty() || !(await holdToGo(mine))) {
      if (session !== mine) return false;
      pane?.onAsk();
      const answer = await platform.askToSave(mine.source().name, canChange());
      if (answer === 'cancel' || moving || session !== mine) return false;
      if (answer === 'discard') {
        discarded = root.inert = true;
        return true;
      }
      if (!(await saveDocument())) return false;
    }
    return session === mine;
  }

  /* Stops the input of a document that is about to go. False where it has
     changes, also in a cell that is still open, and it goes on. */
  async function holdToGo({ changes }: Session) {
    const focused = frame.hasFocus();
    root.inert = true;
    let clean = true;
    if (state.editing && state.rights.edit) {
      clean = !(await changes.pageHasEdits());
    } else if (state.editing) {
      // Its answer comes after what the page had to say before.
      await ask('getPosition').catch(() => null);
    }
    if (clean && !changes.dirty()) return true;
    stay();
    if (focused) frame.focus();
    return false;
  }

  /** It does not go after all. */
  function stay() {
    if (moving) return;
    discarded = root.inert = false;
  }

  function teardown() {
    opening.abort();
    // One that did not get to the screen is still there to restore.
    if (restoring) autosave.leave();
    else autosave.forget();
    restoring = false;
    keptId = null;
    parents = [];
    stay();
    keeper.stop();
    session?.close();
    session = null;
    state = newState();
    frame.clear();
    search.offer(false);
    strip.reset();
    paintPresenting(false);
    textScale.show(null);
    textScale.close();
    parts.close();
    showAlert(null);
    showStale(0);
    upBtn.hidden = true;
    zoomBar.hidden = true;
    cutNote.hidden = true;
    paintChrome();
  }

  /* Shows the document in a new frame. With `ready` it can still stay as it is. */
  async function render(ready?: () => Promise<boolean>) {
    const mine = session;
    if (!mine) return;
    const { html, sheets, cuts } = await mine.render();
    if (session !== mine || (ready && !(await ready()))) return;
    state.resume.editing ||= state.editing;
    Object.assign(state, { sheets, cuts, editing: false, canUndo: false, canRedo: false });
    strip.showInTable(false);
    showStale(0);
    mine.changes.rendered();
    showSheetCut();
    paintChrome();
    frame.mount(html);
  }

  /*
    A new frame after a save changed what the file holds. The new frame goes to
    where the reader was once it reports in.
  */
  async function renderAgain() {
    const mine = session;
    const position = await mine?.position();
    // Not over another document, nor over something typed meanwhile.
    if (!mine || session !== mine || mine.changes.inPage()) return;
    await render(async () => {
      if (!(await holdStill(mine)) || session !== mine) return false;
      state.resume.position = position;
      return true;
    });
  }

  /* Stops the input of a page without changes, for another to take its place.
     False where there are changes: they stay, and the page goes on. */
  async function holdStill({ changes }: Session) {
    if (!frame.isMounted()) return false;
    const goOn = frame.hold();
    if (!(await changes.pageHasEdits())) return true;
    goOn();
    return false;
  }

  /* What lies over the document, but for the overview. */
  function closePopups() {
    strip.closePopups();
    textScale.close();
    sheetTabs.closeMenu();
  }

  /* Escape closes one thing at a time, and then leaves the edit mode. */
  function closeTopmost() {
    if (sheetTabs.isMenuOpen()) sheetTabs.closeMenu();
    else if (strip.closeTopmost()) return;
    else if (search.isOpen()) search.close();
    else if (textScale.isOpen()) textScale.close();
    else if (state.editing) setMode(false);
  }

  /*
    The document is there and says what it offers. The engine answered for the
    format and the document; the page answers for the markup it was given.
  */
  async function onReady(page: any) {
    const stays = frame.watch();
    const { rights, resume } = state;
    const edit = rights.edit && page?.editing?.editable === true;
    const calls: string[] = edit ? page.editing.gestures : [];
    const [zoom, shown, scale, layouts] = await Promise.all([
      ask('getZoom').catch(() => 1),
      session?.opened.parts === 'sheet' ? ask('getPage').catch(() => 0) : 0,
      page?.textScale ? ask('getTextScale').catch(() => null) : null,
      calls.includes('insertSlide') ? ask('editing.slideLayouts').catch(() => []) : [],
    ]);
    if (!stays()) return;

    const mark = rights.mark && page?.annotation === true;
    state.rights = {
      edit,
      mark,
      arrange: rights.arrange && mark,
      present: rights.present && page?.presentation === true,
    };
    state.offers = {
      calls,
      formats: calls.includes('format') ? page.editing.formats : [],
      sheet: page?.sheets === true,
      slideLayouts: Array.isArray(layouts) ? layouts.map(String) : [],
      drawing: session?.opened.drawing === true,
      marks: mark,
    };
    state.index = Number(shown) || 0;
    strip.offer(state.offers);
    textScale.show(typeof scale === 'number' ? scale : null);
    search.offer(page?.search === true);
    paintZoom(Number(zoom) || 1);
    zoomBar.hidden = false;
    paintChrome();
    void parts.refresh();
    state.resume = newState().resume;
    if (resume.editing && edit) setMode(true);
    // after the mode, which takes the last message away
    showRefused();
    if (resume.position) call('setPosition', resume.position);
    if (resume.entry !== null) {
      frame.focus();
      frame.focusEntry(resume.entry);
    }
    readyHook?.();
  }

  function takeSheetNames(names: unknown) {
    if (!Array.isArray(names) || !names.length) return;
    state.sheets = names.map(String);
    showSheetCut();
    paintChrome();
    if (session?.opened.parts === 'sheet') void parts.refresh();
  }

  /* The page owns the wording; the window decides what a reader sees. */
  function onRendererEvent(type: unknown, detail: any) {
    switch (type) {
      case 'ready':
        void onReady(detail);
        break;
      case 'zoomChange':
        paintZoom(Number(detail?.zoom) || 1);
        break;
      case 'editModeChange':
        state.editing = detail?.editing === true;
        if (detail?.reason) showAlert(REFUSALS[detail.reason] ?? detail.message, 'warn');
        paintChrome();
        break;
      case 'editChange':
        session?.changes.reportEdits(detail?.dirty === true);
        state.canUndo = detail?.canUndo === true;
        state.canRedo = detail?.canRedo === true;
        // An undo can bring back a sheet, or take one.
        if (takesSheets()) ask('editing.sheetNames').then(takeSheetNames, () => {});
        if (session?.opened.parts === 'slide') parts.refreshSoon();
        keepSoon();
        paintChrome();
        break;
      case 'pageChange':
        state.index = Number(detail?.page) || 0;
        parts.showCurrent();
        showSheetCut();
        paintSheetTabs();
        break;
      case 'editRefused':
        showAlert(REFUSALS[detail?.reason] ?? detail?.message ?? 'That edit was not taken.', 'warn');
        break;
      case 'annotationRefused':
        showAlert('A PDF keeps at least one of its own pages.', 'warn');
        break;
      case 'presentationChange':
        paintPresenting(detail?.running === true);
        break;
      case 'textScaleChange':
        textScale.show(Number(detail) || 1);
        break;
      case 'annotationToolChange':
        strip.showArmed(typeof detail?.tool === 'string' ? detail.tool : null);
        break;
      case 'cellsStale':
        onStale(Array.isArray(detail?.cells) ? detail.cells.length : 0);
        break;
      case 'selectionChange':
        strip.showSelection(detail ?? {});
        break;
      case 'searchChange':
        search.paintHits(detail ?? {});
        break;
      case 'annotationChange':
        // `count` only says whether something is pending. After an erase it
        // can be 0 with an undo left.
        session?.changes.reportMarks(Number(detail?.count) > 0);
        state.canUndo = detail?.canUndo === true;
        state.canRedo = detail?.canRedo === true;
        void parts.refresh();
        keepSoon();
        paintChrome();
        break;
      case 'error':
        console.warn(`renderer error ${detail?.code}: ${detail?.message}`);
        break;
    }
  }

  function paintZoom(zoom: number) {
    currentZoom = zoom;
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    zoomOutBtn.disabled = zoom <= ZOOM_MIN;
    zoomInBtn.disabled = zoom >= ZOOM_MAX;
  }

  /* The label follows at once, so quick presses each take a step; the
     page's `zoomChange` confirms it. */
  function nudgeZoom(factor: number) {
    const value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, currentZoom * factor));
    paintZoom(value);
    call('setZoom', value);
  }

  /** Whether documents follow the dark mode of the system. */
  let darken = darkenDocuments.get();

  /* Opens a file in this window. */
  async function open(src: Source, { password = null, kept, position = null, entry, ...how }: OpenHow = {}) {
    teardown();
    opening = new AbortController();
    const { signal: current } = opening;
    parents = how.parents ?? [];
    keptId = kept?.id ?? null;
    restoring = kept !== undefined;
    autosave.opened();
    if (kept) autosave.adopt(kept.id, () => void platform.freeCheckpoint(kept.id));
    busy = true;
    try {
      const request = { name: src.name, bytes: src.bytes, password, darken, textScale: keptTextScale() };
      const opened = await openDocument(backend, request, current, {
        busy: setBusy,
        askPassword: (wrong) => askPassword(src.name, wrong, current),
      });
      session = createSession(opened, src, frame, { editing: () => state.editing, handedOver: keepSoon });
      if (kept && !isStill(backend, kept.kind, opened.mimeType)) throw new OpenError(NOT_RESTORED, '');
      state.rights = opened.rights;
      state.resume = { editing: !src.bytes, position, entry: entry ?? null };
      await setBusy(`Rendering ${src.name}…`);
      current.throwIfAborted();
      await showFirst(src);
      current.throwIfAborted();
    } catch (e: any) {
      if (current.aborted) return;
      if (e instanceof OpenError) return failed(e.message, e.detail);
      return failed(
        `${src.name} could not be opened`,
        e?.message ? String(e.message) : 'Something went wrong in the viewer.',
      );
    }
    if (kept) {
      restoring = false;
      session.changes.markRestored();
      paintChrome();
    }
    busy = false;
    if (!src.path) return;
    rememberRecent(src.path);
    if (!kept) void offerKept(src.path);
  }

  /* The document takes the place of the panel. */
  async function showFirst(src: Source) {
    try {
      showName(src);
      const up = parents.at(-1);
      upBtn.hidden = !up;
      if (up) {
        upBtn.title = `Back to ${up.name}`;
        upBtn.setAttribute('aria-label', upBtn.title);
      }
      showResult(true);
      await render();
    } catch (e) {
      throw openErrorOf(e, src.name);
    }
  }

  /* A document that does not open says why on the idle panel. One from an
     archive goes back to the archive and says it there. */
  async function failed(message: string, detail: string) {
    if (parents.length) {
      await backToArchive(`${message}: ${detail}`);
      return;
    }
    if (restoring) {
      // The file of the user is not what is broken.
      console.warn(message, detail);
      message = NOT_RESTORED;
      detail = '';
    }
    busy = false;
    if (pane) return pane.onFailed(message, detail);
    setIdle(message, detail, true);
  }

  /*
    An entry of the open archive, by its path in the archive: opened in this
    window as the file itself, with the archive one step back, or saved to a
    file. An entry the engine cannot show stays in the list, so the error
    panel does not take the way back.
  */
  async function openEntry(path: string, save: boolean, label: string) {
    const mine = session;
    // One at a time: a double click is two clicks.
    if (!mine || readingEntry) return;
    const archive = mine.source();
    const inline = path.startsWith('data:');
    const name = inline ? label || 'download' : path.slice(path.lastIndexOf('/') + 1) || path;
    let bytes: Uint8Array;
    readingEntry = true;
    try {
      try {
        bytes = inline ? inlineEntry(path) : (await mine.opened.doc.read(path)).bytes;
      } catch (e: any) {
        if (session === mine) showAlert(`${name} could not be read from ${archive.name}: ${e?.message || e?.name || 'Unknown error.'}`);
        return;
      }
      if (save) {
        const target = await platform.pickSaveTarget(name, extensionOf(name));
        if (!target) return;
        try {
          await platform.writeFile(target, bytes);
        } catch (e: any) {
          showAlert(`${name} could not be saved: ${e?.message ?? e}`);
        }
        return;
      }
      const type = await detectType(backend, bytes, name);
      // The archive may have gone while the engine read.
      if (session !== mine) return;
      if (!type?.capabilities?.translateHtml) {
        showAlert(`${name} cannot be shown here. The ↓ beside it saves it.`, 'warn');
        return;
      }
    } finally {
      readingEntry = false;
    }
    await open({ bytes, name, path: null }, { parents: [...parents, { ...archive, entry: path }] });
  }

  /* Back to the archive the open document came from. */
  async function openParent() {
    if (!parents.length || !(await mayGo())) return;
    await backToArchive();
  }

  /* Opens the archive the open document came from again, with the focus on
     the entry, and says `error` there. */
  async function backToArchive(error?: string) {
    const up = parents.at(-1);
    if (!up) return;
    await open(up, { parents: parents.slice(0, -1), entry: up.entry });
    // It can fail too, or be overtaken.
    if (error && session?.source() === up) showAlert(error);
  }

  async function openPath(path: string, position: unknown = null): Promise<void> {
    const name = platform.baseName(path);
    if (elsewhere) return elsewhere.open((v) => v.openPath(path, position), name, path);
    showResult(false);
    void setBusy(`Reading ${name}…`);
    opening.abort();
    opening = new AbortController();
    const { signal: current } = opening;
    let bytes: Uint8Array;
    let origin: platform.Origin | null;
    try {
      // Before the bytes: a change in between shows as one.
      origin = await platform.fileOrigin(path);
      bytes = await platform.readFile(path);
    } catch (e: any) {
      forgetRecent(path);
      if (current.aborted) return;
      return failed(`${name} could not be read`, String(e?.message ?? e));
    }
    if (current.aborted) return;
    await open({ bytes, name, path, origin }, { position });
  }

  async function pickAndOpen() {
    // The engine says which types there are.
    await backend.load().catch(() => {});
    let extensions = ['*'];
    try {
      extensions = [...new Set(backend.fileTypes().flatMap((t) => (t.capabilities?.translateHtml ? t.extensions : [])))];
    } catch {
      // Any file, then. Opening it says what is wrong with the engine.
    }
    for (const path of await platform.pickFiles(extensions)) await openPath(path);
  }

  async function openBlank(name: string): Promise<void> {
    if (elsewhere) return elsewhere.open((v) => v.openBlank(name), name);
    await open({ bytes: null, name, path: null });
  }

  /*
    What another window needs to go on with the document: a checkpoint where it
    has changes, else its file and the place. Null where it has to stay.
  */
  async function handOver(): Promise<Moved | null> {
    const mine = session;
    if (busy || moving || !mine) return null;
    const focused = frame.hasFocus();
    // It takes no input from here, so nothing is left behind.
    moving = root.inert = true;
    try {
      return (await alone(() => readyToGo(mine))) ?? null;
    } catch (e: any) {
      moving = root.inert = false;
      if (focused) frame.focus();
      showAlert(`${mine.source().name} could not move to another window. ${e?.message ?? e}`);
      return null;
    }
  }

  async function readyToGo(mine: Session): Promise<Moved> {
    const { name, path, bytes, origin } = mine.source();
    const position = await mine.position();
    // A cell that is still open has a change the page did not report yet.
    const open = state.editing && state.rights.edit && (await mine.changes.pageHasEdits());
    if (!isDirty() && !open) {
      // The other window reads the file, so it has to be the one shown here.
      const now = path && (await platform.fileOrigin(path).catch(() => null));
      if (path && now && (!origin || sameOrigin(origin, now))) return { name, path, position };
      if (!path && !bytes) return { name };
      if (path) throw new Error('Its file is gone or has changed. Save a copy first.');
      throw new Error('It has no file of its own.');
    }
    const id = `moved${Date.now()}`;
    const log = (s: Snapshot | null) => s && JSON.stringify([s.content.logs, s.content.marks]);
    try {
      let shot = await snapshot();
      // What was under way as the input stopped can still arrive.
      for (let i = 0; shot && i < 5; ++i) {
        if (!(await keepSnapshot(id, shot, Date.now()))) throw new Error('Some of its changes cannot be kept. Save it first.');
        const now = await snapshot();
        if (log(now) === log(shot)) return { name, kept: id };
        shot = now;
      }
      throw new Error('Try again in a moment.');
    } catch (e) {
      await platform.discardCheckpoint(id).catch(() => {});
      throw e;
    }
  }

  /*
    The file was opened again. If it changed on the disk, it loads again. With
    changes here too, they stay, and a save asks for another place.
  */
  async function lookAgain() {
    const mine = session;
    const from = mine?.source();
    if (busy || moving || !mine || !from?.path) return;
    const now = await platform.fileOrigin(from.path);
    if (!now || !from.origin || sameOrigin(from.origin, now)) return;
    const bytes = await platform.readFile(from.path).catch(() => null);
    if (!bytes || session !== mine || mine.source() !== from || busy) return;
    if (!(await reopen(mine, { ...from, bytes, origin: now })) && session === mine) leaveFile(mine);
  }

  /* Opens `from` in the place of the document, where the reader was. False
     where the document has changes, also in a cell that is still open: it stays. */
  async function reopen(mine: Session, from: Source): Promise<boolean> {
    const position = frame.isMounted() ? await mine.position() : null;
    if (session !== mine || isDirty()) return false;
    if (state.rights.edit && frame.isMounted() && !(await holdStill(mine))) return false;
    if (session !== mine) return false;
    await open(from, { password: mine.opened.password, parents, position });
    return true;
  }

  function sayChanged(mine: Session) {
    showAlert(`${mine.source().name} has changed since then. Save a copy to keep both.`, 'warn', [
      ['Save a copy', () => void saveDocument(true)],
    ]);
  }

  /*
    Prints the view on screen. The engine renders it once more, with every
    part laid out and with light colours, and a print window shows it as a
    top-level page. Tauri prints a top-level page on all three systems, but on
    macOS not a frame inside one.
  */
  async function print() {
    const mine = session;
    if (!mine) return;
    const { changes, opened } = mine;
    const { name, bytes: file } = mine.source();
    showAlert(null);
    let printDoc: OpenDocument | null = null;
    try {
      const bytes = isDirty() || !file ? (await alone(() => collect(mine)))!.bytes : file.slice();
      if (changes.hasRefused()) {
        await renderAgain().catch((e) => console.warn(e));
        // else the new page says it, once it is ready
        if (changes.isBehind()) showRefused();
      }
      const enums = backend.enums();
      printDoc = await backend.open(bytes, {
        lazyLayout: false,
        editable: false,
        textDocumentMargin: true,
        ...SHEET_CAPS,
        colorScheme: enums.HtmlColorScheme.light,
        name,
      });
      if (opened.password !== null && (await printDoc.isPasswordEncrypted())) await printDoc.decrypt(opened.password);
      // Of a workbook, only the sheet shown.
      const views = await printDoc.listViews();
      const view =
        views.find((v) => v.name === (state.sheets[state.index] ?? 'document') && (opened.parts !== 'sheet' || v.name !== 'document')) ??
        views.find((v) => v.name === 'document') ??
        views[0];
      const html = (await printDoc.render(view.index)).html;
      await platform.startPrint(name, withoutScripts(html));
    } catch (e: any) {
      if (session === mine) showAlert(`${name} could not be printed: ${e?.message ?? e}`);
    } finally {
      void printDoc?.close().catch(() => {});
      paintChrome();
    }
  }

  /* Renders the open document again, for a new colour scheme. */
  async function reload() {
    const mine = session;
    if (!mine || moving) return;
    if ((await reopen(mine, mine.source())) || session !== mine) return;
    showAlert('The new setting applies to the next document. Save this one first to see it here.', 'warn');
  }

  // The landing panel.
  pickBtn.addEventListener('click', () => void pickAndOpen());
  for (const btn of blankBtns) {
    btn.addEventListener('click', () => void openBlank(`Untitled.${btn.dataset.viewerBlank ?? 'odt'}`));
  }
  recentsClearBtn.addEventListener('click', () => {
    clearRecents();
    paintRecents();
  });

  passwordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const answer = passwordAnswer;
    passwordAnswer = null;
    const value = passwordInput.value;
    passwordInput.value = '';
    answer?.(value);
  });
  function cancelPassword() {
    if (parents.length) {
      void backToArchive();
      return;
    }
    pane?.onFailed();
  }
  passwordCancelBtn.addEventListener('click', cancelPassword);
  passwordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelPassword();
  });

  upBtn.addEventListener('click', () => void openParent());

  /* A file is dragged over the window. */
  function highlight(on: boolean) {
    zone.classList.toggle('border-dashed', !on);
    for (const c of DROP_ACTIVE) zone.classList.toggle(c, on);
  }

  penBtn.addEventListener('click', () => setMode(!state.editing));
  saveBtn.addEventListener('click', () => void saveDocument());
  printBtn.addEventListener('click', () => void print());

  // The selection is in the frame, so the frame keeps the focus.
  keepFocus(...undoBtns, ...redoBtns);

  /** Whether the pages, slides or sheets can be changed now. */
  function canChangeParts() {
    if (!state.editing) return false;
    switch (session?.opened.parts) {
      case 'page':
        return state.rights.arrange;
      case 'slide':
        return state.offers.slideLayouts.length > 0;
      case 'sheet':
        return takesSheets();
      default:
        return false;
    }
  }

  presentBtn.addEventListener('click', () => present(true));
  presentStopBtn.addEventListener('click', () => present(false));
  // Escape leaves the full screen, and the page does not see the key.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && presenting) present(false);
  }, { signal });

  async function moveSheet(step: number) {
    const to = (await ask('getPage')) + step;
    if (to >= 0 && to < state.sheets.length) call('editing.moveSheet', { index: to });
  }

  for (const b of undoBtns) b.addEventListener('click', () => call(state.rights.mark ? 'annotation.undo' : 'editing.undo'));
  for (const b of redoBtns) b.addEventListener('click', () => call(state.rights.mark ? 'annotation.redo' : 'editing.redo'));

  zoomInBtn.addEventListener('click', () => nudgeZoom(ZOOM_STEP));
  zoomOutBtn.addEventListener('click', () => nudgeZoom(1 / ZOOM_STEP));
  zoomLabel.addEventListener('click', () => call('resetZoom'));

  /* What the menu bar does with the document. */
  function menu(id: string) {
    if (moving) return;
    switch (id) {
      case 'save':
        void saveDocument(false);
        break;
      case 'save-as':
        void saveDocument(true);
        break;
      case 'print':
        void print();
        break;
      case 'find':
        search.open();
        break;
      case 'find-next':
        search.next(1);
        break;
      case 'find-previous':
        search.next(-1);
        break;
      case 'edit-mode':
        if (canChange()) setMode(!state.editing);
        break;
      case 'zoom-in':
        nudgeZoom(ZOOM_STEP);
        break;
      case 'zoom-out':
        nudgeZoom(1 / ZOOM_STEP);
        break;
      case 'zoom-fit':
        call('resetZoom');
        break;
      case 'text-larger':
        textScale.step(1);
        break;
      case 'text-smaller':
        textScale.step(-1);
        break;
    }
  }

  // The viewer of a document opens one at once, and shows no start screen.
  if (pane) actions.hidden = true;
  else setIdle(IDLE_TITLE, IDLE_HINT);
  showResult(false);

  /* A checkpoint of the open document goes to the disk, comes back and goes. */
  async function smokeCheckpoint() {
    const { content, about } = (await snapshot())!;
    const { bytes } = await makeCheckpoint(keeper, content);
    const id = `smoke${Date.now()}`;
    await platform.keepCheckpoint({ ...about, path: null, origin: null, id, time: Date.now() }, bytes);
    const listed = (await platform.checkpoints()).some((c) => c.id === id);
    const back = await platform.checkpointBytes(id);
    await platform.dropCheckpoint(id);
    if (!listed || back.length !== bytes.length) throw new Error('the checkpoint did not come back');
    if ((await platform.checkpoints()).some((c) => c.id === id)) throw new Error('the checkpoint did not go');
    return ` kept=${bytes.length}B`;
  }

  /* Called once each time a frame reports that it is ready. */
  let readyHook: (() => void) | null = null;

  return {
    openPath,
    openBlank,
    restore,
    handOver,
    lookAgain,
    kept: () => keptId,
    mayGo,
    stay,
    menu,
    highlight,
    pick: () => void pickAndOpen(),
    /** Says on the start screen what did not open. */
    fail: (message: string, detail: string) => setIdle(message, detail, true),
    /** Says it over the document. False where a question is there already. */
    warn(message: string) {
      if (alertNote.querySelector('button')) return false;
      showAlert(message, 'warn');
      return true;
    },
    /** The start screen shows again: looks for recent files and checkpoints, and
     *  what did not open is old. */
    refresh() {
      setIdle(IDLE_TITLE, IDLE_HINT);
      paintRecents();
      void paintKept();
    },
    focus: frame.focus,
    setDarken(on: boolean) {
      darken = on;
      void reload();
    },
    /** The document goes out of sight, and with it what lies over the window. */
    hide() {
      if (presenting) {
        present(false);
        paintPresenting(false);
      }
      closePopups();
    },
    /** The changes are kept now: the document or the window goes to the back. */
    leave: () => autosave.now(),
    /** The window closes. The checkpoint goes too, unless it has something
     *  that was neither saved nor discarded. */
    async forget() {
      if (restoring || (isDirty() && !discarded)) autosave.leave();
      else autosave.forget();
      await dropping;
    },
    dispose() {
      teardown();
      life.abort();
      parts.stop();
      backend.stop();
    },
    /** Opens the file, waits for the frame, and gives what the window shows. */
    async smoke(path: string, saveTo: string | null, password: string | null): Promise<string> {
      /* Runs `step` and waits for the frame it mounts to report. */
      const shown = async (step: () => Promise<void>) => {
        const ready = new Promise<void>((resolve) => {
          readyHook = resolve;
        });
        await step();
        if (!session) throw new Error(trail.join(' > '));
        await Promise.race([
          ready,
          new Promise((_, reject) => setTimeout(() => reject(new Error('the frame did not report')), 30000)),
        ]);
        readyHook = null;
      };
      await shown(async () => open({ bytes: await platform.readFile(path), name: platform.baseName(path), path }, { password }));
      const names = (state.sheets.length ? state.sheets : ['document']).join('|');
      // An archive opens its first entry as a click on it does, and goes back.
      let entry = '';
      if (session?.opened.archive) {
        const listing = new DOMParser().parseFromString((await session.opened.doc.render(0)).html, 'text/html');
        const first = listing.querySelector('.odr-files-name a[href]')?.getAttribute('href');
        if (!first) throw new Error('the archive lists no entry');
        const archive = session.source().name;
        await shown(() => openEntry(first, false, ''));
        if (parents.at(-1)?.name !== archive) throw new Error(`${first} did not open: ${trail.at(-1)}`);
        entry = ` entry=${session?.source().name}`;
        await shown(openParent);
        if (session?.source().name !== archive || parents.length) throw new Error('the way back did not reach the archive');
      }
      let saved = '';
      // Only a document that the window would save.
      if (saveTo && session && canChange()) {
        const { bytes } = await collect(session);
        await platform.writeFile(saveTo, bytes);
        const back = await platform.readFile(saveTo);
        if (back.length !== bytes.length) throw new Error(`wrote ${bytes.length} bytes, read ${back.length}`);
        saved = ` saved=${bytes.length}B`;
        if (session.opened.password !== null) {
          const copy = await backend.open(back, {});
          if (!(await copy.isPasswordEncrypted())) throw new Error('the copy has no password');
          await copy.decrypt(password ?? '');
          await copy.close();
          saved += ' encrypted';
        }
        saved += await smokeCheckpoint();
      }
      return `${session?.source().name}: views=[${names}] editable=${state.rights.edit} markable=${state.rights.mark} searchable=${search.isOffered()} engine=${backend.version() || __ODR_VERSION__}${entry}${saved}`;
    },
  };
}
