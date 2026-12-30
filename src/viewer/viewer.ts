/*
  The viewer of one document, ported from the website (`src/scripts/viewer.ts`).

  The document lives in an iframe that runs the scripts of the renderer and
  `frame-bridge.js`, and nothing else of ours. The frame is sandboxed without
  `allow-same-origin`, so this side never touches its DOM: every command goes
  over `postMessage`, and every answer comes back the same way. The engine
  holds the open document. An edit goes into it, and a save comes out of it.

  The differences from the website:
  - The engine is a `Backend`, and every call to it is async.
  - A save writes the file on disk. "Save As" picks a new path.
  - A spreadsheet shows one tab for each sheet, as on Android.
  - The landing panel lists the recent documents.
  - The menu and the window belong to `shell.ts`, which has a viewer for each
    document and one for the start screen.
*/
import type { Backend, OpenDocument, OpenOptions, View } from '../core/backend';
import * as platform from '../platform';
import { darkenDocuments } from '../preferences';
import { clearRecents, forgetRecent, recentFiles, rememberRecent } from '../recents';
import bridgeSource from './frame-bridge.js?raw';
import { createAutosave } from './autosave';
import { createColourTools } from './colour-tools';
import { createCommentForm } from './comment-form';
import { controlsOf, keepFocus } from './controls';
import { paneMarkup, recentItem, toneOf } from './markup';
import type { Elsewhere, PaneEvents } from './shell';
import { applyLog, type SheetOp } from './apply-log';
import type { Page } from './page';
import { createParts, type PartKind } from './parts';
import { pictureOf } from './picture';
import { createSearch } from './search';
import { createSheetTabs } from './sheet-tabs';
import { createSignature, SIGNATURE_INK } from './signature';
import { createTextScale, keptTextScale } from './text-scale';

/*
  The most cells that one sheet writes. The markup of a sheet goes into
  `srcdoc` as one string, so a big sheet costs memory and time before
  anything paints. A styled cell is about 226 bytes, so this is about 45 MB.
  Android caps at 100,000 rows and 500 columns, and that cap applies too.
*/
const SHEET_CELL_BUDGET = 200_000;
const SHEET_LIMIT = { rows: 100_000, columns: 500 };

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_STEP = 1.25;

const DROP_ACTIVE = ['border-primary', 'bg-primary-container/30'];

const IDLE_TITLE = 'Start';
const IDLE_HINT = 'Make a new document, or open one. You can also drop a file anywhere in this window.';

/* The width of a line that the Draw tool makes. */
const INK_WIDTH = 2;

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

/* What can go in at the caret, and the call of `odr.editing` that puts it
   there. A text takes all three, a slide only the picture. */
const INSERTS: Record<string, string> = {
  picture: 'insertImage',
  table: 'insertTable',
  comment: 'insertComment',
};

/* The row and column edits of a sheet, as the table of a text takes them at
   the caret's cell. */
const TABLE_EDITS: Record<string, string> = {
  insertRows: 'insertTableRow',
  deleteRows: 'removeTableRow',
  insertColumns: 'insertTableColumn',
  deleteColumns: 'removeTableColumn',
  removeTable: 'removeTable',
};

/* `#rrggbb` to the 0..1 rgb triple that the annotator takes. */
function rgbOf(hex: string): number[] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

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

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/* The bridge goes after the scripts of the renderer, at the end of the body. */
function withBridge(html: string) {
  const script = `<script>${bridgeSource}</script>`;
  const end = html.lastIndexOf('</body>');
  return end < 0 ? html + script : html.slice(0, end) + script + html.slice(end);
}

/* The print window shows the markup as a top-level page. It needs no script:
   the print render lays out everything, and the scripts are the editor. */
function withoutScripts(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script')) s.remove();
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

/* A file to open: the bytes and the path they came from. A blank document
   has no bytes, and a document that was never saved has no path. */
const NOT_RESTORED = 'The unsaved changes could not be restored.';

interface Source {
  bytes: Uint8Array | null;
  name: string;
  path: string | null;
  /** The file at `path` as the bytes were read or written. */
  origin?: platform.Origin | null;
  /** In an archive the open document came from: the path of that entry. */
  entry?: string;
}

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
  const strip = find('strip');
  const tools = find('tools');
  const backBtn = find<HTMLButtonElement>('back');
  const groupBtns = all<HTMLButtonElement>('group');
  const groupedEls = all('in');
  const wideEls = all('wide');
  const formatGroup = find('format');
  const styleBtns = all<HTMLButtonElement>('style');
  const alignBtns = all<HTMLButtonElement>('align');
  const structureGroup = find('structure');
  const structureBtns = all<HTMLButtonElement>('structure-call');
  const sizeSelect = find<HTMLSelectElement>('size');
  const sizeStepBtns = all<HTMLButtonElement>('size-step');
  const slidesGroup = find('slides');
  const slideOnly = all('slide-only');
  const slideBtns = all<HTMLButtonElement>('slide-call');
  const layoutSelect = find<HTMLSelectElement>('layout');
  const keyedEls = all('key');
  const fontSelect = find<HTMLSelectElement>('font');
  const listsGroup = find('lists');
  const indentBtns = all<HTMLButtonElement>('indent');
  const labelSelect = find<HTMLSelectElement>('label');
  const restartBtn = find<HTMLButtonElement>('restart');
  const insertsGroup = find('inserts');
  const insertBtns = all<HTMLButtonElement>('insert');
  const imageInput = find<HTMLInputElement>('image');
  const drawGroup = find('drawing');
  const drawBtns = all<HTMLButtonElement>('draw');
  const signToast = find('sign-toast');
  const presentBtn = find<HTMLButtonElement>('present');
  const presentStopBtn = find<HTMLButtonElement>('present-stop');
  const markGroups = all('mark');
  const toolBtns = all<HTMLButtonElement>('tool');
  const history = find('history');
  /* In the bar in a narrow window, at the end of the strip in a wide one. */
  const undoBtns = all<HTMLButtonElement>('undo');
  const redoBtns = all<HTMLButtonElement>('redo');
  const openOnly = all('open');

  let currentFrame: HTMLIFrameElement | null = null;
  let currentDoc: OpenDocument | null = null;
  /** The source of the open document. A save replaces the bytes and the path. */
  let source: Source | null = null;
  /** Whether the open document is an archive, whose entries open from its list. */
  let isArchive = false;
  /** The archives the open document was opened from, the innermost last. */
  let parents: Source[] = [];
  /** The archive entry that takes the focus once the frame reports in. */
  let entryOnReady: string | null = null;
  /** True while an entry of the archive is read or saved. */
  let readingEntry = false;
  /** True from the start of an open until the document shows. */
  let busy = false;

  let spreadsheet = false;
  /** The page adds, removes and moves sheets: an editable workbook, no csv. */
  let sheetEdits = false;
  /** The names of the sheets: the engine's views after the first, and after an
      edit what the page answers. */
  let sheetNames: string[] = [];
  /** The sheet or slide the page shows, from 0, as it reports it. */
  let pageIndex = 0;

  let canEdit = false;
  let canFormat = false;
  let canMark = false;
  let sheet = false;
  let editOnReady = false;
  let modeOn = false;
  let armedTool: string | null = null;
  /** What the log of the page holds, as the page reports it. */
  let editDirty = false;
  /** Edits that the page handed over, and no file has yet. */
  let appliedUnsaved = false;
  /** Of these, the logs that the engine does not have yet. */
  let taken: string[] = [];
  let canUndo = false;
  let canRedo = false;
  /** Marks and page changes of a pdf that no save carries yet. */
  let marksDirty = false;
  /** A save carried marks, so taking one back is a change too. */
  let marksSaved = false;
  /** Grows with each change of the marks, to tell one made during a save. */
  let marksVersion = 0;
  let currentZoom = 1;
  /** The layouts a new slide starts from; a presentation has some. */
  let slideLayouts: string[] = [];
  let textBoxes = false;
  /** The keys `odr.editing.format` takes in this document. */
  let formatKeys: string[] = [];
  /** The calls of `odr.editing` this page takes. */
  let gestures: string[] = [];
  /** The pen or the eraser of a document, armed until it is pressed again. */
  let drawing: 'pen' | 'eraser' | null = null;
  /** What can go in at the caret: `picture`, `table`, `comment`. */
  let inserts: string[] = [];
  /** Whether the caret is in a table of a text. */
  let inTable = false;
  /** The kind of list the selection is in. */
  let list: string | null = null;
  /** Whether the pages of the open pdf can be moved, turned, added and
      removed. Its permissions can refuse that and still take marks. */
  let canArrange = false;
  let canPresent = false;
  let isDrawing = false;
  /** A slide show runs. */
  let presenting = false;
  /** Where the reader was, for the next frame to go to once it reports in. */
  let positionOnReady: unknown = null;
  /** What the logs of the page apply to: the file as it was opened. */
  let logBase: Uint8Array | null = null;
  /** The mime type of what is open. */
  let kind: string | undefined;
  /** How the document opened, for a second decode. */
  let opened: { options: OpenOptions; blank: number | undefined } | null = null;
  /** The logs that the engine has, in order. */
  let applied: string[] = [];
  /** What the overview lists; null for a document without parts. */
  let partKind: PartKind | null = null;

  let passwordAnswer: ((password: string | null) => void) | null = null;
  let encrypted = false;
  let savePassword: string | null = null;

  /** Answers the frame owes, by the id of the question. */
  const asks = new Map<number, (detail: { value?: any; error?: string }) => void>();
  let nextAsk = 1;

  /** The open document is a checkpoint, which its file does not have yet. */
  let restored = false;
  /** The checkpoint that this document is, from the start of its restore. */
  let keptId: string | null = null;
  /** It is on its way to the screen. */
  let restoring = false;
  /** Grows with each open and close, so that an open that is overtaken stops. */
  let opening = 0;
  /** It is on its way to another window. */
  let moving = false;
  /** The user let the changes go, and the document is about to close. */
  let discarded = false;
  /** The file of the document as it was opened or last saved. */
  let origin: platform.Origin | null = null;

  /** False for a document beside or behind the one in use: it must not take the focus. */
  const inFront = () => pane?.isActive() !== false;
  const dirty = () => editDirty || appliedUnsaved || marksDirty || taken.length > 0 || restored;

  /* `*` because the frame has no origin to name. */
  function post(message: Record<string, unknown>) {
    currentFrame?.contentWindow?.postMessage(message, '*');
  }

  /** Calls `odr.<name>` in the page, without an answer. */
  function call(name: string, ...args: unknown[]) {
    post({ call: name, args });
  }

  /* A call with an answer. A frame that never answers - torn down meanwhile -
     fails the ask rather than hanging the button that waits on it. */
  function ask(name: string, ...args: unknown[]): Promise<any> {
    return question({ call: name, args });
  }

  function question(message: Record<string, unknown>): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = nextAsk++;
      const timer = window.setTimeout(() => {
        asks.delete(id);
        reject(new Error('The document did not answer.'));
      }, 5000);
      asks.set(id, ({ value, error }) => {
        window.clearTimeout(timer);
        if (error === undefined) resolve(value);
        else reject(new Error(error));
      });
      post({ ...message, id });
    });
  }

  function answered(detail: { id: number; value?: any; error?: string }) {
    const settle = asks.get(detail?.id);
    asks.delete(detail?.id);
    settle?.(detail);
  }

  /* An edit that first asks the page where it is. One at a time, so that a
     second press asks after the first one moved. */
  let turn: Promise<void> = Promise.resolve();
  function inTurn(step: () => Promise<void>) {
    const frame = currentFrame;
    turn = turn.then(() => (frame === currentFrame ? step() : undefined)).catch((e) => console.warn(e));
  }

  const format = (style: Record<string, unknown>) => call('editing.format', style);

  const page: Page = { call, ask, focus: () => currentFrame?.focus() };

  const search = createSearch(root, page);
  const textScale = createTextScale(root, signal, (scale) => call('setTextScale', scale));
  const signature = createSignature(root, () => armSignature());

  const comment = createCommentForm(root, {
    async insert(content) {
      const frame = currentFrame;
      const done = await ask('editing.insertComment', content).catch(() => false);
      return done === true && currentFrame === frame;
    },
    focusPage: page.focus,
  });

  const colours = createColourTools(root, signal, {
    apply(tool, hex) {
      if (tool.startsWith('mark:')) recolourMark(tool.slice(5));
      // The pen takes the colour at once, and a colour picked for it arms it.
      else if (tool === 'pen') inTurn(() => arm('pen'));
      else format({ [tool]: hex });
    },
    documentColours: async () => (canEdit ? ask('editing.documentColors') : null),
  });

  const sheetTabs = createSheetTabs(root, signal, {
    turnTo: turnToSheet,
    select(index) {
      turnToSheet(index);
      pageIndex = index;
      showSheetCut();
      paintSheetTabs();
    },
    insert: () => call('editing.insertSheet', {}),
    move: (step) => inTurn(() => moveSheet(step)),
    remove: () => call('editing.removeSheet', {}),
  });

  const parts = createParts(root, signal, {
    document: () => ({
      kind: partKind,
      editing: modeOn,
      changeable: canChangeParts(),
      arrangeable: canArrange,
      markable: canMark,
      sheetNames,
      current: pageIndex,
    }),
    page,
    decode: decodeAgain,
    setCurrent(index) {
      pageIndex = index;
    },
    slideLayout,
    inTurn,
    say: (message) => showAlert(message, 'warn'),
  });

  function showName() {
    const { name, path } = source!;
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

  function setBusy(message: string) {
    trail.push(message);
    passwordForm.hidden = true;
    spinner.hidden = false;
    idleIcon.hidden = true;
    actions.hidden = true;
    hint.hidden = true;
    status.textContent = message;
    status.classList.remove('text-red-600', 'dark:text-red-400');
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

  /* Lets the busy message paint before the engine starts a long call. */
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

  function askPassword(name: string, wrong: boolean): Promise<string | null> {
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
    return new Promise((resolve) => {
      passwordAnswer = resolve;
    });
  }

  function friendlyError(e: any, name: string): [string, string] {
    switch (e?.name) {
      case 'UnsupportedFileType':
      case 'UnknownFileType':
        return [`${name} is not a format we can open`, 'Try an ODT, DOCX, XLSX, PPTX or PDF file.'];
      case 'FileEncrypted':
        return [`${name} is password-protected`, 'Open it again, and type its password.'];
      case 'FileNotFound':
      case 'NoDocumentFile':
        return [`${name} could not be read`, 'The file looks empty or truncated.'];
      default:
        return [`${name} could not be opened`, e?.message ? String(e.message) : 'Unknown error.'];
    }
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
  let cuts = new Map<string, View['sheetCut']>();
  function showSheetCut() {
    showCut(cuts.get(sheetNames.length ? sheetNames[pageIndex] : ''));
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

  /** Set until the sheet is rendered again: a save takes the marks off. */
  let wentStale = false;
  /** The engine computed cells that the page still shows with their old value. */
  let behind = false;
  /** The engine refused edits of the page, and the user has not read so yet. */
  let dropped = false;
  /** Why the engine has only half of a log. No save can go on from there. */
  let halfDone: Error | null = null;
  function showDropped() {
    if (dropped) showAlert('Some of your changes could not be saved and were taken back.');
    dropped = false;
  }
  function showStale(count: number) {
    if (count) wentStale = true;
    if (!count) {
      staleNote.hidden = true;
      return;
    }
    staleNote.textContent = `${count} formula ${count === 1 ? 'cell shows a result' : 'cells show results'} that the app could not compute after your edit. A save computes ${count === 1 ? 'it' : 'them'} again.`;
    staleNote.hidden = false;
  }

  function showUncomputed(recalc: any) {
    const count = (recalc?.unevaluated?.length ?? 0) + (recalc?.circular?.length ?? 0);
    if (!count) return;
    staleNote.textContent = `${count} formula ${count === 1 ? 'cell' : 'cells'} could not be computed here. A spreadsheet app computes ${count === 1 ? 'it' : 'them'} when it opens the saved file.`;
    staleNote.hidden = false;
  }

  let saidDirty = false;
  function paintChrome() {
    if (dirty() !== saidDirty) {
      saidDirty = !saidDirty;
      pane?.onDirty(saidDirty);
    }
    const changeable = canEdit || canMark;
    penBtn.hidden = !changeable;
    saveBtn.hidden = !(changeable && (modeOn || dirty() || source?.path === null));
    penEdit.hidden = canMark;
    penMark.hidden = !canMark;
    const penLabel = modeOn
      ? 'Done'
      : canMark
        ? canArrange
          ? 'Mark up this PDF, or change its pages'
          : 'Mark up this PDF'
        : 'Edit this document';
    // what to do with the frame, where the strip has no room to say it
    penBtn.title = modeOn ? `${penLabel}. ${editHint()}` : penLabel;
    penBtn.setAttribute('aria-label', penLabel);
    penBtn.setAttribute('aria-pressed', String(modeOn));
    penIcon.classList.toggle('sm:hidden', modeOn);
    penDone.hidden = !modeOn;
    penBtn.classList.toggle('sm:px-3', modeOn);
    penBtn.classList.toggle('bg-primary', modeOn);
    penBtn.classList.toggle('text-on-primary', modeOn);
    penBtn.classList.toggle('border-transparent', modeOn);
    penBtn.classList.toggle('border-outline', !modeOn);
    penBtn.classList.toggle('hover:bg-surface', !modeOn);

    // A document that was never saved has no file yet, so its first save is a
    // "Save As". That works also without changes.
    saveBtn.disabled = !(dirty() || (source !== null && source.path === null));

    presentBtn.hidden = !canPresent;
    // A narrow bar has no room for them beside undo and redo, nor for Print
    // beside Save.
    presentBtn.classList.toggle('max-sm:hidden', modeOn);
    textScale.setCompact(modeOn);
    printBtn.classList.toggle('max-sm:hidden', !saveBtn.hidden);

    strip.hidden = !modeOn;
    history.hidden = !modeOn;
    if (!modeOn) {
      colours.close();
      comment.close();
    }
    formatGroup.hidden = !canFormat;
    for (const el of keyedEls) el.hidden = !(el.dataset.viewerKey ?? '').split(' ').some(takes);
    listsGroup.hidden = !(canFormat && (takes('list') || gestures.includes('shiftIndent')));
    for (const b of indentBtns) b.hidden = !gestures.includes('shiftIndent');
    insertsGroup.hidden = !(canEdit && inserts.length);
    for (const b of insertBtns) b.hidden = !inserts.includes(b.dataset.viewerInsert ?? '');
    drawGroup.hidden = !(canEdit && gestures.includes('setTool'));
    drawGroup.dataset.viewerIn = sheet ? 'draw' : 'insert';
    for (const b of drawBtns) b.setAttribute('aria-pressed', String(b.dataset.viewerDraw === drawing));
    colours.setSheet(sheet);
    for (const b of alignBtns) b.hidden = sheet && b.dataset.viewerAlign === 'justify';
    // In a text, the rows and columns are those of the table the caret is in.
    structureGroup.hidden = !(canEdit && (sheet ? gestures.includes('insertRows') : inTable));
    for (const b of structureBtns) {
      if (b.dataset.viewerStructureCall === 'removeTable') b.hidden = sheet;
    }
    slidesGroup.hidden = !(canEdit && (slideLayouts.length > 0 || textBoxes));
    for (const el of slideOnly) el.hidden = slideLayouts.length === 0;
    paintSheetTabs();
    for (const el of markGroups) el.hidden = !canMark;
    parts.paint();
    for (const b of undoBtns) b.disabled = !canUndo;
    for (const b of redoBtns) b.disabled = !canRedo;
    for (const b of toolBtns) {
      b.setAttribute('aria-pressed', String(b.dataset.viewerTool === armedTool));
    }
    // a closed group shows that its pen or marker is on
    const armed = [...drawBtns, ...toolBtns].find((b) => b.getAttribute('aria-pressed') === 'true');
    const armedIn = armed?.closest<HTMLElement>('[data-viewer-in]')?.dataset.viewerIn;
    for (const b of groupBtns) {
      if (armedIn && b.dataset.viewerGroup === armedIn) b.setAttribute('aria-pressed', 'true');
      else b.removeAttribute('aria-pressed');
    }
    signToast.hidden = armedTool !== 'stamp';
    layoutStrip();
  }

  /* What to do with the frame below while the pen is down. */
  function editHint() {
    return canMark
      ? 'Select text, then a tool, to mark it once. A pressed tool marks every selection; Draw draws on the page, and a tap places your signature.'
      : sheet
        ? canFormat
          ? 'Type a value or a formula such as =SUM(B2:B4) into a cell. Drag over cells, or click a header, to format them or to add and remove rows and columns.'
          : 'Type into a cell; Enter keeps the value, Escape drops it. Click a header to add and remove rows and columns. A csv has no styles.'
        : slideLayouts.length
          ? 'Click into an outlined text box to type. The slide buttons act on the slide the caret is in, or else the one at the top.'
          : textBoxes
            ? 'Click into an outlined text box to type, or add one to the page.'
            : canFormat
              ? takes('underline')
                ? 'Type into the document. Select some text for the buttons, or use the keyboard shortcuts for bold, italic and underline. "- " or "1. " starts a list.'
                : 'Type into the document. Select some text for the buttons, or use the keyboard shortcuts for bold and italic. "- " or "1. " starts a list. A block this editor cannot write back whole stays as it is.'
              : 'Type into the file. It is plain text, so it saves as UTF-8 with no styles.';
  }

  /** Whether the selection can be given this property. */
  function takes(key: string) {
    return formatKeys.includes(key);
  }

  /*
    The strip in one row, every group opened out, where it fits. Where it does
    not, groups close into their buttons, one at a time, until it does. A group
    button swaps the row for that group's tools and a way back.
  */
  const COLLAPSE = ['draw', 'insert', 'list', 'slide', 'table', 'lines', 'text'];
  let openGroup: string | null = null;

  function layoutStrip() {
    if (strip.hidden) return;
    const groups = new Set<string>();
    for (const el of groupedEls) if (!el.closest('[hidden]')) groups.add(el.dataset.viewerIn ?? '');

    const closed = new Set<string>();
    const apply = (open: string | null) => {
      const shown = (group: string) => (open === null ? !closed.has(group) : group === open);
      for (const el of groupedEls) el.style.display = shown(el.dataset.viewerIn ?? '') ? '' : 'none';
      for (const el of wideEls) {
        const group = el.dataset.viewerWide ?? '';
        el.style.display = open === null && groups.has(group) && !closed.has(group) ? '' : 'none';
      }
      for (const b of groupBtns) b.hidden = !(open === null && closed.has(b.dataset.viewerGroup ?? ''));
      backBtn.hidden = open === null;
    };
    apply(null);
    for (const group of COLLAPSE) {
      if (tools.scrollWidth <= tools.clientWidth + 1) break;
      if (!groups.has(group)) continue;
      closed.add(group);
      apply(null);
    }
    if (openGroup !== null && !closed.has(openGroup)) openGroup = null;
    if (openGroup !== null) apply(openGroup);
  }

  function openStripGroup(group: string | null, fromKeyboard: boolean) {
    const from = openGroup;
    openGroup = group;
    layoutStrip();
    if (fromKeyboard) {
      (group === null
        ? [...groupBtns].find((b) => b.dataset.viewerGroup === from)
        : backBtn
      )?.focus();
    }
  }

  /* The layouts of the open presentation, in the order `insertSlide` counts
     them. The one picked stays picked while the document is open; a new one
     starts on Title and Content, where it has one. */
  function paintLayouts() {
    const picked = layoutSelect.value;
    layoutSelect.replaceChildren(
      ...slideLayouts.map((name, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.textContent = name;
        return option;
      }),
    );
    const fallback = Math.max(0, slideLayouts.indexOf('Title and Content'));
    layoutSelect.value = picked && Number(picked) < slideLayouts.length ? picked : String(fallback);
  }

  function paintSheetTabs() {
    const changeable = canEdit && sheetEdits && modeOn;
    sheetTabs.paint(sheet ? { names: sheetNames, current: pageIndex, changeable } : null);
  }

  function closeCell() {
    post({ odrViewer: true, type: 'closeCell' });
  }

  /* A cell still open is taken first: its editor would stay over the other sheet. */
  function turnToSheet(index: number) {
    closeCell();
    call('setPage', index);
  }

  function paintSelection(style: Record<string, unknown>) {
    const pressed: Record<string, boolean> = {
      superscript: style.position === 'super',
      subscript: style.position === 'sub',
      orderedList: style.list === 'ordered',
      unorderedList: style.list === 'unordered',
    };
    for (const b of styleBtns) {
      const name = b.dataset.viewerStyle ?? '';
      b.setAttribute('aria-pressed', String(pressed[name] ?? style[name] === true));
    }
    paintFont(typeof style.font === 'string' ? style.font : '');
    paintList(style);
    colours.showSelection(style);
    for (const b of alignBtns) b.setAttribute('aria-pressed', String(style.align === b.dataset.viewerAlign));
    const size = typeof style.size === 'string' ? style.size : '';
    sizeSelect.value = [...sizeSelect.options].some((o) => o.value === size) ? size : '';
    selectedSize = parseFloat(size) || null;
    paintSizeSteps();
  }

  /* The select has the families most computers have, and the one the
     selection is in. */
  function paintFont(font: string) {
    fontSelect.querySelector('[data-own]')?.remove();
    if (font && ![...fontSelect.options].some((o) => o.value === font)) {
      const option = new Option(font, font);
      option.dataset.own = '';
      fontSelect.add(option, 1);
    }
    fontSelect.value = font;
  }

  const LABELS: Record<string, { label: object; name: string }[]> = JSON.parse(labelSelect.dataset.labels ?? '{}');

  /* A slide's list counts through, so it takes no start of its own. */
  function paintList(style: Record<string, unknown>) {
    const kind = typeof style.list === 'string' ? style.list : null;
    if (kind !== list || !labelSelect.options.length) {
      labelSelect.replaceChildren(
        new Option('–', ''),
        ...(LABELS[kind ?? ''] ?? []).map(({ label, name }) => new Option(name, JSON.stringify(label))),
      );
    }
    list = kind;
    const label = style.listLabel ? JSON.stringify(style.listLabel) : '';
    labelSelect.value = [...labelSelect.options].some((o) => o.value === label) ? label : '';
    labelSelect.disabled = list === null;
    restartBtn.disabled = !('listStart' in style) || slideLayouts.length > 0;
    restartBtn.setAttribute('aria-pressed', String(typeof style.listStart === 'number'));
  }

  /* A step is there while the selection has one size and a next one that way. */
  function paintSizeSteps() {
    for (const b of sizeStepBtns) b.disabled = nextSize(Number(b.dataset.viewerSizeStep)) === undefined;
  }

  /** The size the selection has, in points; none where its runs differ. */
  let selectedSize: number | null = null;

  /** The next of the select's sizes above or below the selection's. */
  function nextSize(step: number) {
    const current = selectedSize;
    if (current === null) return undefined;
    const sizes = [...sizeSelect.options].map((o) => parseFloat(o.value)).filter((n) => n > 0);
    return step > 0 ? sizes.find((n) => n > current) : sizes.findLast((n) => n < current);
  }

  function stepSize(step: number) {
    const next = nextSize(step);
    if (next) format({ size: `${next}pt` });
  }

  function setMode(on: boolean) {
    showAlert(null);
    if (canMark) {
      modeOn = on;
      if (!on) disarmMark();
      paintChrome();
    } else if (canEdit) {
      call(on ? 'editing.enable' : 'editing.disable');
      // A sheet computes its formula cells in the page. The module loads now,
      // so that the first edit does not wait for it.
      if (on && sheet) call('editing.loadFormulas');
    }
    if (on && inFront()) currentFrame?.focus();
  }

  /*
    A tool button does one of three things, and only the page can tell which,
    because only the page can see the selection. The annotator's `press`
    decides: with text selected, the tool marks that selection once, and then
    no tool stays armed. Without a selection, a press arms the tool, and a
    second press disarms it. An armed tool marks every selection as it is
    made.
  */
  function pressMark(tool: string) {
    if (tool !== 'stamp') call('annotation.press', tool, markStyle(tool));
    else if (armedTool === 'stamp') disarmMark();
    else if (signature.strokes()) armSignature();
    else signature.open();
  }

  /* As the document editor's highlight colour does: it marks a selection once,
     and it recolours the tool if the tool is armed. Otherwise only the input
     keeps the colour. */
  function recolourMark(tool: string) {
    call('annotation.recolor', tool, markStyle(tool));
  }

  const markStyle = (tool: string) => ({ color: rgbOf(colours.colourOf(`mark:${tool}`)), width: INK_WIDTH });

  /* A signature goes where the next tap is and never onto a selection, so it is
     armed without `press`. */
  function armSignature() {
    call('annotation.setStamp', { strokes: signature.strokes() });
    call('annotation.setColor', rgbOf(SIGNATURE_INK.color));
    call('annotation.setWidth', SIGNATURE_INK.width);
    call('annotation.setTool', 'stamp');
  }

  function disarmMark() {
    call('annotation.setTool', null);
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
    const frame = currentFrame;
    const from = modeOn ? ask('editing.currentSlide').catch(() => null) : Promise.resolve(null);
    void from.then((slide) => {
      if (currentFrame !== frame) return;
      if (typeof slide === 'number') call('presentation.start', slide);
      else call('presentation.start');
    });
    void frameHost.requestFullscreen?.().catch(() => {});
    currentFrame?.focus();
  }

  function paintPresenting(on: boolean) {
    presenting = on;
    for (const c of PRESENTING) frameHost.classList.toggle(c, on);
    presentStopBtn.hidden = !on;
    if (!on && document.fullscreenElement === frameHost) void document.exitFullscreen().catch(() => {});
  }

  async function insertPicture(file: File) {
    const frame = currentFrame;
    try {
      const image = await pictureOf(file);
      if (currentFrame !== frame) return;
      call('editing.insertImage', image);
      if (inFront()) currentFrame?.focus();
    } catch (e) {
      showAlert(
        e instanceof RangeError
          ? `${file.name} is larger than 10 MB, so it cannot go into the document.`
          : `${file.name} is not a picture the app can read.`,
        'warn',
      );
    }
  }

  /*
    Whether a save changed cells the page does not show anew: ones it could not
    compute, and ones on another sheet than the edit. The page computes only
    the sheet that is edited.
  */
  function needsRender(ops: SheetOp[], recalc: any) {
    if (!recalc || !Object.values(recalc).some((cells: any) => cells.length)) return false;
    const sheets = new Set<number>();
    for (const { sheet } of [...ops, ...recalc.changed]) if (sheet !== undefined) sheets.add(sheet);
    return wentStale || sheets.size > 1 || ops.some((o) => o.op.endsWith('Sheet'));
  }

  /*
    Puts the edits of the page into the engine, and gives what they were. After
    this, the page and the engine agree, so the log of the page starts again.
    The file on disk does not have the edits yet.
  */
  async function applyPageEdits() {
    const ops: SheetOp[] = [];
    if (!currentDoc || canMark) return ops;
    if (halfDone) throw halfDone;
    // A cell that is still open does not count as an edit, but it goes along.
    if (modeOn || editDirty) {
      const before = appliedUnsaved;
      appliedUnsaved ||= editDirty;
      try {
        await question({ odrViewer: true, type: 'take' });
      } catch (e) {
        if (!taken.length) appliedUnsaved = before;
        throw e;
      }
      // The page counts them no more, and the save can fail.
      if (dirty()) keepSoon();
    }
    const doc = currentDoc;
    const logs = taken;
    const done = applied;
    while (logs.length) {
      appliedUnsaved = true;
      let kept: SheetOp[];
      try {
        kept = await applyLog(doc, logs[0]);
      } catch (e: any) {
        if (currentDoc === doc && /could not be taken back/.test(e?.message)) halfDone = e;
        throw e;
      }
      // Whole: a replay drops the same edits again, and gives the same ids.
      done.push(logs[0]);
      ops.push(...kept);
      if (kept.length < JSON.parse(logs.shift()!).ops.length) {
        // What came after was made on a page that has the refused edits.
        logs.length = 0;
        if (currentDoc === doc) dropped = behind = true;
      }
    }
    return ops;
  }

  /*
    Every change since `logBase`, in order: what the page handed over, and what
    it still has. It keeps the ids it was rendered with, so its logs fit the
    file as it was opened, and not as a save wrote it.
  */
  async function changes(): Promise<string[]> {
    for (;;) {
      const count = applied.length + taken.length;
      const log: string | null = modeOn || editDirty ? await ask('editing.getOperations') : null;
      // A save can take the log over meanwhile. It would be in here twice.
      if (count === applied.length + taken.length) return [...applied, ...taken, ...(log ? [log] : [])];
    }
  }

  /* Whether the page has edits that it did not hand over. It takes what a cell
     holds only as the cell closes, so that comes first. True without an answer. */
  async function hasPageEdits() {
    closeCell();
    const log: string | null = await ask('editing.getOperations').catch(() => null);
    return log === null || JSON.parse(log).ops.length > 0;
  }

  /* One save or print after the other: each starts with what the engine has. */
  let last: Promise<unknown> = Promise.resolve();
  function alone<T>(job: () => Promise<T> | undefined): Promise<T | undefined> {
    const next = last.then(job);
    last = next.catch(() => {});
    return next;
  }

  /* The bytes of the document with every change of the page. */
  async function currentBytes(): Promise<{ bytes: Uint8Array; recalc: any }> {
    if (!currentDoc) throw new Error('No document is open.');
    if (canMark) {
      const payload = await ask('annotation.getAnnotations');
      if (!payload) throw new Error('The marks could not be read back.');
      return { bytes: await currentDoc.annotate(payload), recalc: null };
    }
    const ops = await applyPageEdits();
    const recalc = sheet ? await currentDoc.recalculate() : null;
    behind ||= needsRender(ops, recalc);
    const bytes = encrypted ? await currentDoc.save(savePassword ?? '') : await currentDoc.save();
    return { bytes, recalc };
  }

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
    if (!currentDoc || !source || !(canEdit || canMark)) return false;
    const doc = currentDoc;
    showAlert(null);
    let picked: string | null = null;
    if (as || !source.path) {
      picked = await platform.pickSaveTarget(source.path ?? source.name, extensionOf(source.name));
      if (!picked || currentDoc !== doc) return false;
      if (await pane?.isOpen(picked)) {
        showAlert(`${platform.baseName(picked)} is open too. Close it first, or pick another name.`);
        return false;
      }
    }
    const save = async () => {
      // The save before this one can have changed the path.
      const target = picked ?? source?.path;
      if (currentDoc !== doc || !target) return false;
      if (!picked && (await fileChanged(target))) {
        if (currentDoc === doc) leaveFile();
        return false;
      }
      return currentDoc === doc && writeTo(target);
    };
    return (await alone(save)) ?? false;
  }

  async function writeTo(target: string): Promise<boolean> {
    if (!source) return false;
    const doc = currentDoc;
    saveBtn.disabled = true;
    await nextFrame();
    try {
      const version = marksVersion;
      const { bytes, recalc } = await currentBytes();
      await platform.writeFile(target, bytes);
      if (currentDoc !== doc) return false;
      source = { bytes, name: platform.baseName(target), path: target };
      rememberRecent(target);
      showName();
      appliedUnsaved = false;
      restored = false;
      marksSaved = canMark;
      marksDirty = marksVersion !== version;
      // The file has the changes, so the checkpoint goes. What was typed while
      // the file was written starts the next one.
      autosave.forget();
      if (dirty()) keepSoon();
      const now = await platform.fileOrigin(target);
      if (currentDoc !== doc) return false;
      origin = source.origin = now;
      if (!canMark) {
        // The file is written: a render that fails leaves the old page.
        if (behind) await renderAgain().catch((e) => console.warn(e));
        showUncomputed(recalc);
        // else the new page says it, once it is ready
        if (behind) showDropped();
      }
      return true;
    } catch (e: any) {
      if (currentDoc !== doc) return false;
      const detail = e?.message || e?.name || String(e) || 'Unknown error.';
      showAlert(`${source.name} could not be saved: ${detail} Your changes are still here.`);
      return false;
    } finally {
      paintChrome();
    }
  }

  /*
    Checkpoints. The page's changes go into a second decode of the file, in an
    engine of its own, and the document that makes is kept in the data
    directory of the app. The user's file is written by a save alone. A
    document with a password is kept only as the engine encrypts it, so its
    raw changes are never written.
  */
  const at = (time: number) =>
    new Date(time).toLocaleString(undefined, {
      timeStyle: 'short',
      ...(new Date(time).toDateString() === new Date().toDateString() ? {} : { dateStyle: 'medium' }),
    });
  /** The last checkpoint asked to go. A window that closes waits for it. */
  let dropping: Promise<unknown> = Promise.resolve();
  const drop = (id: string) => (dropping = platform.dropCheckpoint(id).catch((e) => console.warn(e)));

  /** The changes as they are now, with what a checkpoint of them needs. */
  async function changesNow() {
    const from = opened;
    const edits = canMark ? [] : await changes();
    const done = applied.length;
    const marks: string | null = canMark ? await ask('annotation.getAnnotations') : null;
    const position = await ask('getPosition').catch(() => null);
    if (!from || from !== opened || !source || (canMark && !marks)) return null;
    return {
      base: logBase,
      blank: from.blank,
      edits,
      done,
      marks,
      password: encrypted ? (savePassword ?? '') : null,
      about: { name: source.name, kind, path: source.path, origin, position },
    };
  }

  async function keepChanges(id: string, changes: NonNullable<Awaited<ReturnType<typeof changesNow>>>, time: number) {
    let made: { bytes: Uint8Array; whole: boolean };
    try {
      made = await makeCheckpoint(changes);
    } catch (e) {
      // The next one gets a new engine: this one may be broken.
      keeper.stop();
      throw e;
    }
    await platform.keepCheckpoint({ ...changes.about, id, time }, made.bytes);
    return made.whole;
  }

  const autosave = createAutosave({
    busy: () => question({ odrViewer: true, type: 'busy' }).catch(() => true),
    read: changesNow,
    keep: keepChanges,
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

  async function makeCheckpoint(from: {
    base: Uint8Array | null;
    blank: number | undefined;
    edits: string[];
    /** How many of them the engine of the page has. */
    done: number;
    marks: string | null;
    password: string | null;
    about: { name: string };
  }) {
    await keeper.load();
    const options = { name: from.about.name };
    const doc = from.base ? await keeper.open(from.base.slice(), options) : await keeper.create(from.blank!, {});
    try {
      const locked = from.password !== null;
      if (locked) await doc.decrypt(from.password!);
      // What the engine of the page refused, the user knows of.
      let whole = true;
      for (const [i, log] of from.edits.entries()) {
        const kept = await applyLog(doc, log);
        if (i >= from.done && kept.length < JSON.parse(log).ops.length) whole = false;
      }
      const bytes =
        from.marks !== null
          ? await doc.annotate(from.marks)
          : locked
            ? await doc.save(from.password!)
            : await doc.save();
      // A checkpoint of a document with a password must need it too.
      if (locked) {
        const again = await keeper.open(bytes.slice(), options);
        const kept = await again.isPasswordEncrypted();
        void again.close();
        if (!kept) throw new Error('The copy has no password.');
      }
      return { bytes, whole };
    } finally {
      void doc.close().catch(() => {});
    }
  }

  function keepSoon() {
    if (dirty()) autosave.changed();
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
      if (currentDoc) showAlert(message);
      else return failed(message ?? '', '');
    };
    const mine = opening;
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
    if (mine !== opening) return void platform.freeCheckpoint(kept.id);
    const changed = now !== null && !sameOrigin(kept.origin, now);
    // Without its original, a save asks for a place too.
    await openSafely({ bytes, name: kept.name, path: changed || !now ? null : kept.path }, null, [], kept);
    if (changed && restored) sayChanged();
  }

  /** Whether the file is another one than was opened or last saved. */
  async function fileChanged(path: string) {
    const now = await platform.fileOrigin(path);
    return now !== null && origin !== null && !sameOrigin(origin, now);
  }

  /* The file belongs to another program now, so a save asks for a place. */
  function leaveFile() {
    source = { ...source!, path: null, origin: null };
    showName();
    paintChrome();
    sayChanged();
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
    const doc = currentDoc;
    const kept = (await platform.checkpoints().catch(() => [])).find((c) => c.path === path);
    if (!kept || currentDoc !== doc || dirty()) return;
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
    const doc = currentDoc;
    if (!doc) return true;
    // What was typed while a save ran is asked about again.
    while (dirty() || !(await holdToGo())) {
      if (currentDoc !== doc) return false;
      pane?.onAsk();
      const answer = await platform.askToSave(source?.name ?? 'This document', canEdit || canMark);
      if (answer === 'cancel' || moving || currentDoc !== doc) return false;
      if (answer === 'discard') {
        discarded = root.inert = true;
        return true;
      }
      if (!(await saveDocument())) return false;
    }
    return currentDoc === doc;
  }

  /* Stops the input of a document that is about to go. False where it has
     changes, also in a cell that is still open, and it goes on. */
  async function holdToGo() {
    const focused = document.activeElement === currentFrame;
    root.inert = true;
    let clean = true;
    if (modeOn && canEdit) {
      clean = !(await hasPageEdits());
    } else if (modeOn) {
      // Its answer comes after what the page had to say before.
      await ask('getPosition').catch(() => null);
    }
    if (clean && !dirty()) return true;
    stay();
    if (focused) currentFrame?.focus();
    return false;
  }

  /** It does not go after all. */
  function stay() {
    if (moving) return;
    discarded = root.inert = false;
  }

  function teardown() {
    // One that did not get to the screen is still there to restore.
    if (restoring) autosave.leave();
    else autosave.forget();
    stay();
    restoring = false;
    opening++;
    keeper.stop();
    restored = false;
    keptId = null;
    origin = null;
    passwordAnswer?.(null);
    passwordAnswer = null;
    encrypted = false;
    savePassword = null;
    for (const [, settle] of asks) settle({ error: 'The document was closed.' });
    asks.clear();
    modeOn = false;
    canEdit = false;
    canFormat = false;
    canMark = false;
    sheet = false;
    editOnReady = false;
    editDirty = false;
    appliedUnsaved = false;
    taken = [];
    wentStale = behind = dropped = false;
    halfDone = null;
    canUndo = false;
    canRedo = false;
    marksDirty = false;
    marksSaved = false;
    armedTool = null;
    signToast.hidden = true;
    search.offer(false);
    openGroup = null;
    selectedSize = null;
    paintSizeSteps();
    formatKeys = [];
    gestures = [];
    drawing = null;
    inserts = [];
    inTable = false;
    canArrange = false;
    canPresent = false;
    isDrawing = false;
    paintPresenting(false);
    textScale.show(null);
    textScale.close();
    comment.close();
    signature.close();
    paintFont('');
    paintList({});
    slideLayouts = [];
    textBoxes = false;
    positionOnReady = null;
    layoutSelect.replaceChildren();
    colours.close();
    spreadsheet = false;
    sheetEdits = false;
    sheetNames = [];
    pageIndex = 0;
    logBase = null;
    opened = null;
    applied = [];
    partKind = null;
    parts.close();
    showAlert(null);
    showStale(0);
    void currentDoc?.close().catch(() => {});
    currentDoc = null;
    source = null;
    isArchive = false;
    parents = [];
    entryOnReady = null;
    upBtn.hidden = true;
    frameHost.replaceChildren();
    currentFrame = null;
    zoomBar.hidden = true;
    cutNote.hidden = true;
    paintChrome();
  }

  /* A new iframe for each render, in a container that is visible already. */
  function mountFrame(html: string) {
    const frame = document.createElement('iframe');
    frame.title = 'Rendered document';
    // `allow-scripts` without `allow-same-origin`: the scripts of the renderer
    // run, and the document gets an opaque origin. See the website viewer.
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.className = 'h-full w-full border-0';
    frameHost.replaceChildren(frame);
    currentFrame = frame;
    frame.srcdoc = withBridge(html);
  }

  /*
    Shows the document in a new frame: its "document" view, or the only one of
    a file that has none. A workbook has a view per sheet after it, which names
    the tabs.
  */
  async function render(ready?: () => Promise<boolean>) {
    if (!currentDoc) return;
    const doc = currentDoc;
    const views = await doc.listViews();
    if (!views.length) throw new Error('The document has nothing to show.');
    const whole = Math.max(0, views.findIndex((v) => v.name === 'document'));
    const html = (await doc.render(views[whole].index)).html;
    if (currentDoc !== doc || (ready && !(await ready()))) return;
    sheetNames = spreadsheet ? views.filter((_, i) => i !== whole).map((v) => v.name) : [];
    editOnReady = modeOn || editOnReady;
    modeOn = false;
    drawing = null;
    editDirty = false;
    inTable = false;
    canUndo = false;
    canRedo = false;
    showStale(0);
    wentStale = behind = false;
    cuts = new Map(views.map((v, i) => [i === whole ? '' : v.name, v.sheetCut]));
    showSheetCut();
    paintChrome();
    mountFrame(html);
  }

  /*
    A new frame after a save changed what the file holds. The new frame goes to
    where the reader was once it reports in.
  */
  async function renderAgain() {
    const doc = currentDoc;
    const position = await ask('getPosition').catch(() => null);
    // Not over another document, nor over something typed meanwhile.
    if (currentDoc !== doc || editDirty) return;
    await render(async () => {
      if (!(await holdStill()) || currentDoc !== doc) return false;
      positionOnReady = position;
      return true;
    });
  }

  /* Stops the input of a page without changes, for another to take its place.
     False where there are changes: they stay, and the page goes on. */
  async function holdStill() {
    const frame = currentFrame;
    if (!frame) return false;
    const focused = document.activeElement === frame;
    frame.inert = true;
    if (!(await hasPageEdits())) return true;
    frame.inert = false;
    if (focused) frame.focus();
    return false;
  }

  /* What lies over the document, but for the overview. */
  function closePopups() {
    colours.close();
    textScale.close();
    sheetTabs.closeMenu();
  }

  window.addEventListener('message', (event) => {
    if (!currentFrame || event.source !== currentFrame.contentWindow) return;
    const m = event.data;
    // The renderer posts strings, the bridge objects.
    if (typeof m === 'string') {
      onPage(m);
      return;
    }
    if (!m || m.odrViewer !== true) return;
    switch (m.type) {
      case 'background':
        // The canvas the renderer painted, for the frame to wear on the
        // overscroll. On the element, so the document stays as it was written.
        if (m.color && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(m.color)) {
          currentFrame.style.background = m.color;
        }
        break;
      case 'answer':
        answered(m);
        break;
      case 'taken':
        // Kept here and not by who asked: the page does not have them any more.
        if (JSON.parse(m.value).ops.length) taken.push(m.value);
        answered(m);
        paintChrome();
        break;
      case 'focus':
        pane?.onTouch();
        break;
      case 'press':
        pane?.onTouch();
        closePopups();
        parts.hideMenu();
        break;
      case 'table':
        inTable = m.inside === true;
        paintChrome();
        break;
      case 'escape':
        if (sheetTabs.isMenuOpen()) sheetTabs.closeMenu();
        else if (colours.isOpen()) colours.close();
        else if (comment.isOpen()) comment.close();
        else if (search.isOpen()) search.close();
        else if (textScale.isOpen()) textScale.close();
        else if (modeOn) setMode(false);
        break;
      case 'next':
        pane?.onNext(m.step === -1 ? -1 : 1);
        break;
      case 'find':
        search.open();
        break;
      case 'link':
        if (typeof m.href === 'string') platform.openLink(m.href);
        break;
      case 'entry':
        if (isArchive && typeof m.path === 'string' && m.path) {
          void openEntry(m.path, m.save === true, typeof m.name === 'string' ? m.name : '');
        }
        break;
    }
  }, { signal });

  /*
    The document is there and says what it offers. The engine answered for the
    format and the document; the page answers for the markup it was given.
  */
  async function onReady(offers: any) {
    const frame = currentFrame;
    const calls: string[] = offers?.editing?.editable === true ? offers.editing.gestures : [];
    const [zoom, shown, scale, layouts] = await Promise.all([
      ask('getZoom').catch(() => 1),
      spreadsheet ? ask('getPage').catch(() => 0) : 0,
      offers?.textScale ? ask('getTextScale').catch(() => null) : null,
      calls.includes('insertSlide') ? ask('editing.slideLayouts').catch(() => []) : [],
    ]);
    if (!frame || currentFrame !== frame) return;

    canEdit = canEdit && offers?.editing?.editable === true;
    gestures = calls;
    sheet = offers?.sheets === true;
    canFormat = canEdit && gestures.includes('format');
    formatKeys = canFormat ? offers.editing.formats : [];
    inserts = Object.keys(INSERTS).filter((what) => gestures.includes(INSERTS[what]));
    // A csv is one sheet and stays one.
    sheetEdits = gestures.includes('insertSheet');
    textBoxes = gestures.includes('insertTextBox');
    pageIndex = Number(shown) || 0;
    slideLayouts = Array.isArray(layouts) ? layouts.map(String) : [];
    paintLayouts();
    canMark = canMark && offers?.annotation === true;
    canArrange = canArrange && canMark;
    canPresent = canPresent && offers?.presentation === true;
    textScale.show(typeof scale === 'number' ? scale : null);
    search.offer(offers?.search === true);
    paintZoom(Number(zoom) || 1);
    zoomBar.hidden = false;
    paintChrome();
    void parts.refresh();
    if (editOnReady && canEdit) setMode(true);
    // after the mode, which takes the last message away
    showDropped();
    editOnReady = false;
    if (positionOnReady) call('setPosition', positionOnReady);
    positionOnReady = null;
    if (entryOnReady !== null) {
      frame.focus();
      post({ odrViewer: true, type: 'focusEntry', path: entryOnReady });
      entryOnReady = null;
    }
    readyHook?.();
  }

  function takeSheetNames(names: unknown) {
    if (!Array.isArray(names) || !names.length) return;
    sheetNames = names.map(String);
    showSheetCut();
    paintChrome();
    if (partKind === 'sheet') void parts.refresh();
  }

  /*
    What the page posts, rendered with `hostOrigin`: one JSON string of
    `{type, detail}`, the answer to an `ask` or a callback. The page owns the
    wording; the window decides what a reader sees.
  */
  function onPage(message: string) {
    let type: unknown;
    let detail: any;
    try {
      ({ type, detail } = JSON.parse(message));
    } catch {
      return;
    }
    switch (type) {
      case 'answer':
        answered(detail);
        break;
      case 'ready':
        void onReady(detail);
        break;
      case 'zoomChange':
        paintZoom(Number(detail?.zoom) || 1);
        break;
      case 'editModeChange':
        modeOn = detail?.editing === true;
        // The page puts the pen away with the mode.
        if (!modeOn) drawing = null;
        if (detail?.reason) showAlert(REFUSALS[detail.reason] ?? detail.message, 'warn');
        paintChrome();
        break;
      case 'editChange':
        editDirty = detail?.dirty === true;
        canUndo = detail?.canUndo === true;
        canRedo = detail?.canRedo === true;
        // An undo can bring back a sheet, or take one.
        if (sheetEdits) ask('editing.sheetNames').then(takeSheetNames, () => {});
        if (partKind === 'slide') parts.refreshSoon();
        keepSoon();
        paintChrome();
        break;
      case 'pageChange':
        pageIndex = Number(detail?.page) || 0;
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
        armedTool = typeof detail?.tool === 'string' ? detail.tool : null;
        paintChrome();
        break;
      case 'cellsStale':
        showStale(Array.isArray(detail?.cells) ? detail.cells.length : 0);
        break;
      case 'selectionChange':
        paintSelection(detail ?? {});
        break;
      case 'searchChange':
        search.paintHits(detail ?? {});
        break;
      case 'annotationChange':
        // `count` only says whether something is pending. After an erase it
        // can be 0 with an undo left.
        marksVersion++;
        marksDirty = marksSaved || Number(detail?.count) > 0;
        canUndo = detail?.canUndo === true;
        canRedo = detail?.canRedo === true;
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

  function typeInfo(fileType: number | undefined) {
    return fileType === undefined ? undefined : backend.fileTypes().find((t) => t.fileType === fileType);
  }

  /* Whether a checkpoint is still of the kind it was made of. A damaged one can
     pass as plain text. Edits can turn a csv into plain text, so any text will
     do for a text. */
  function sameKind(kind: string | undefined, info: ReturnType<typeof typeInfo>) {
    if (!kind || info?.mimeTypes?.[0] === kind) return true;
    const text = backend.enums().FileCategory.text;
    return info?.category === text && backend.fileTypes().some((t) => t.category === text && t.mimeTypes?.[0] === kind);
  }

  /* The type a file name states by its ending. */
  function typeNamed(name: string) {
    const ext = extensionOf(name);
    return backend.fileTypes().find((t) => t.capabilities?.translateHtml && t.extensions?.includes(ext));
  }

  function blankType(name: string): number | undefined {
    const ext = extensionOf(name);
    return backend.fileTypes().find((t) => t.capabilities?.create && t.extensions?.includes(ext))?.fileType;
  }

  /** Whether documents follow the dark mode of the system. */
  let darken = darkenDocuments.get();

  /*
    Opens a source in this window. `knownPassword` is the password from an
    earlier open of the same file, for a render again. `trail` is the archives
    it comes from, the innermost last.
  */
  async function open(src: Source, knownPassword: string | null = null, trail: Source[] = [], kept?: platform.Checkpoint) {
    teardown();
    keptId = kept?.id ?? null;
    autosave.opened();
    if (kept) {
      autosave.adopt(kept.id, () => void platform.freeCheckpoint(kept.id));
      restoring = true;
    }
    const mine = opening;
    const gone = () => mine !== opening;
    parents = trail;
    busy = true;
    setBusy('Starting the engine…');

    try {
      await backend.load();
    } catch (e: any) {
      if (gone()) return;
      const detail = [e?.name, e?.message].filter(Boolean).join(': ');
      return failed('The engine could not start', detail || 'Unknown error.');
    }

    if (gone()) return;
    setBusy(`Opening ${src.name}…`);
    await nextFrame();

    const enums = backend.enums();
    const blank = src.bytes ? undefined : blankType(src.name);
    // Only to look the type up: `open` detects for itself, from the same bytes
    // and name. The name is what tells markdown from plain text.
    let detected: number | undefined;
    if (src.bytes) {
      try {
        detected = (await backend.detect(src.bytes, src.name)).at(-1);
      } catch {
        detected = undefined;
      }
    }
    if (gone()) return;
    let info = typeInfo(src.bytes ? detected : blank);
    // An encrypted Office file does not say what is inside, so its name does
    // until the password opens it.
    if (info?.capabilities?.decrypt && !info.capabilities.translateHtml) info = typeNamed(src.name) ?? info;
    let editableFormat = Boolean(info?.capabilities?.edit && info?.capabilities?.save);

    const scheme = darken && info?.capabilities?.colorScheme ? enums.HtmlColorScheme.system : enums.HtmlColorScheme.light;
    const options: OpenOptions = {
      lazyLayout: true,
      editable: editableFormat,
      editingScope: enums.HtmlEditingScope.document,
      spreadsheetCellLimit: SHEET_CELL_BUDGET,
      spreadsheetLimit: SHEET_LIMIT,
      textDocumentMargin: true,
      hostOrigin: location.origin,
      pdfAnnotationMarkOnSelection: true,
      pdfEnforcePermissions: true,
      colorScheme: scheme,
      name: src.name,
    };
    // A workbook shows one sheet at a time, under the tabs.
    spreadsheet = info?.documentType === enums.DocumentType?.spreadsheet;
    const single = enums.HtmlPageLayout?.single;
    if (spreadsheet && single !== undefined) options.pageLayout = single;
    // A text document opens at the size the reader picked last, so it is laid
    // out once. Other formats have no text size and ignore it.
    const scale = keptTextScale();
    if (scale !== 1) options.textScale = scale;

    opened = { options, blank };
    logBase = src.bytes;
    let doc: OpenDocument;
    try {
      if (src.bytes) {
        // The engine takes its own copy, and the window keeps these bytes for
        // a print and for a render again.
        doc = await backend.open(src.bytes.slice(), options);
      } else if (blank !== undefined) {
        doc = await backend.create(blank, options);
        editOnReady = true;
      } else {
        throw new Error('This engine cannot make that type of document.');
      }
    } catch (e) {
      if (gone()) return;
      const [msg, detail] = friendlyError(e, src.name);
      return failed(msg, detail);
    }
    if (gone()) return void doc.close();
    currentDoc = doc;
    source = src;
    isArchive = info?.category === enums.FileCategory.archive;

    let password: string | null = null;
    if (await doc.isPasswordEncrypted()) {
      encrypted = true;
      let wrong = false;
      for (;;) {
        password = knownPassword ?? (await askPassword(src.name, wrong));
        knownPassword = null;
        // Who closed it has the window now.
        if (password === null || gone()) return;
        setBusy(`Decrypting ${src.name}…`);
        await nextFrame();
        if (gone()) return;
        try {
          await doc.decrypt(password);
          break;
        } catch (e: any) {
          if (gone()) return;
          if (e?.name !== 'WrongPassword') {
            const [msg, detail] = friendlyError(e, src.name);
            return failed(msg, detail);
          }
          wrong = true;
        }
      }
    }
    if (gone()) return;
    savePassword = password;
    // The name said something else than what is inside, so the file opens again
    // with the options for that.
    if (encrypted && doc.fileType !== info?.fileType) {
      info = typeInfo(doc.fileType);
      editableFormat = Boolean(info?.capabilities?.edit && info?.capabilities?.save);
      currentDoc = null;
      void doc.close();
      spreadsheet = info?.documentType === enums.DocumentType?.spreadsheet;
      const again = { ...options, editable: editableFormat };
      if (spreadsheet && single !== undefined) again.pageLayout = single;
      else delete again.pageLayout;
      opened = { options: again, blank };
      doc = await backend.open(src.bytes!.slice(), again);
      if (gone()) return void doc.close();
      currentDoc = doc;
      await doc.decrypt(password ?? '');
    }
    if (kept && !sameKind(kept.kind, info)) return failed(NOT_RESTORED, '');
    kind = info?.mimeTypes?.[0];
    const markableFormat = Boolean(info?.capabilities?.annotate);

    const answers = async (question: () => Promise<boolean>) => {
      try {
        return (await question()) === true;
      } catch {
        return false;
      }
    };
    canEdit = editableFormat && (await answers(async () => (await doc.isEditable()) && (await doc.isSavable(encrypted))));
    canMark =
      markableFormat &&
      (await answers(async () => (await doc.isAnnotatable()) && (await doc.permissions())?.modifyAnnotations !== false));
    // A pdf can refuse a change to its pages and still take marks. Either
    // permission lets a reader rearrange them.
    canArrange =
      canMark &&
      (await answers(async () => {
        const allowed = await doc.permissions();
        return !allowed || allowed.assemble || allowed.modifyContents;
      }));
    const documentType = (await doc.meta().catch(() => ({}) as Record<string, unknown>)).documentType;
    if (gone()) return;
    canPresent = documentType === 'presentation';
    isDrawing = documentType === 'drawing';
    partKind = markableFormat ? 'page' : canPresent ? 'slide' : spreadsheet ? 'sheet' : null;

    setBusy(`Rendering ${src.name}…`);
    await nextFrame();
    if (gone()) return;

    try {
      showName();
      const up = parents.at(-1);
      upBtn.hidden = !up;
      if (up) {
        upBtn.title = `Back to ${up.name}`;
        upBtn.setAttribute('aria-label', upBtn.title);
      }
      origin = kept ? kept.origin : (src.origin ?? null);
      showResult(true);
      await render();
      if (gone()) return;
      if (kept) {
        restoring = false;
        restored = true;
        positionOnReady = kept.position;
        paintChrome();
      }
    } catch (e) {
      if (gone()) return;
      const [msg, detail] = friendlyError(e, src.name);
      return failed(msg, detail);
    }
    busy = false;
    if (src.path) rememberRecent(src.path);
    if (src.path && !kept) void offerKept(src.path);
  }

  async function openSafely(
    src: Source,
    knownPassword: string | null = null,
    trail: Source[] = [],
    kept?: platform.Checkpoint,
  ) {
    const mine = opening + 1;
    try {
      await open(src, knownPassword, trail, kept);
    } catch (e: any) {
      if (mine !== opening) return;
      await failed(`${src.name} could not be opened`, e?.message ? String(e.message) : 'Something went wrong in the viewer.');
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
    const doc = currentDoc;
    const archive = source;
    // One at a time: a double click is two clicks.
    if (!doc || !archive || readingEntry) return;
    const inline = path.startsWith('data:');
    const name = inline ? label || 'download' : path.slice(path.lastIndexOf('/') + 1) || path;
    let bytes: Uint8Array;
    readingEntry = true;
    try {
      try {
        bytes = inline ? inlineEntry(path) : (await doc.read(path)).bytes;
      } catch (e: any) {
        if (currentDoc === doc) showAlert(`${name} could not be read from ${archive.name}: ${e?.message || e?.name || 'Unknown error.'}`);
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
      let detected: number | undefined;
      try {
        detected = (await backend.detect(bytes, name)).at(-1);
      } catch {
        detected = undefined;
      }
      // The archive may have gone while the engine read.
      if (currentDoc !== doc) return;
      if (!typeInfo(detected)?.capabilities?.translateHtml) {
        showAlert(`${name} cannot be shown here. The ↓ beside it saves it.`, 'warn');
        return;
      }
    } finally {
      readingEntry = false;
    }
    await openSafely({ bytes, name, path: null }, null, [...parents, { ...archive, entry: path }]);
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
    await openSafely(up, null, parents.slice(0, -1));
    if (!isArchive || source?.bytes !== up.bytes) return;
    entryOnReady = up.entry ?? null;
    if (error) showAlert(error);
  }

  async function openPath(path: string, position: unknown = null): Promise<void> {
    const name = platform.baseName(path);
    if (elsewhere) return elsewhere.open((v) => v.openPath(path, position), name, path);
    showResult(false);
    setBusy(`Reading ${name}…`);
    const mine = ++opening;
    let bytes: Uint8Array;
    let origin: platform.Origin | null;
    try {
      // Before the bytes: a change in between shows as one.
      origin = await platform.fileOrigin(path);
      bytes = await platform.readFile(path);
    } catch (e: any) {
      forgetRecent(path);
      if (mine !== opening) return;
      return failed(`${name} could not be read`, String(e?.message ?? e));
    }
    if (mine !== opening) return;
    await openSafely({ bytes, name, path, origin });
    if (position && mine + 1 === opening) positionOnReady = position;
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
    await openSafely({ bytes: null, name, path: null });
  }

  /*
    What another window needs to go on with the document: a checkpoint where it
    has changes, else its file and the place. Null where it has to stay.
  */
  async function handOver(): Promise<Moved | null> {
    if (busy || moving || !currentDoc || !source) return null;
    const { name } = source;
    const focused = document.activeElement === currentFrame;
    // It takes no input from here, so nothing is left behind.
    moving = root.inert = true;
    try {
      return (await alone(readyToGo)) ?? null;
    } catch (e: any) {
      moving = root.inert = false;
      if (focused) currentFrame?.focus();
      showAlert(`${name} could not move to another window. ${e?.message ?? e}`);
      return null;
    }
  }

  async function readyToGo(): Promise<Moved> {
    const { name, path, bytes } = source!;
    const position = await ask('getPosition').catch(() => null);
    // A cell that is still open has a change the page did not report yet.
    const open = modeOn && canEdit && (await hasPageEdits());
    if (!dirty() && !open) {
      // The other window reads the file, so it has to be the one shown here.
      const now = path && (await platform.fileOrigin(path).catch(() => null));
      if (path && now && (!origin || sameOrigin(origin, now))) return { name, path, position };
      if (!path && !bytes) return { name };
      if (path) throw new Error('Its file is gone or has changed. Save a copy first.');
      throw new Error('It has no file of its own.');
    }
    const id = `moved${Date.now()}`;
    const log = (c: Awaited<ReturnType<typeof changesNow>>) => c && JSON.stringify([c.edits, c.marks]);
    try {
      let changes = await changesNow();
      // What was under way as the input stopped can still arrive.
      for (let i = 0; changes && i < 5; ++i) {
        if (!(await keepChanges(id, changes, Date.now()))) throw new Error('Some of its changes cannot be kept. Save it first.');
        const now = await changesNow();
        if (log(now) === log(changes)) return { name, kept: id };
        changes = now;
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
    const doc = currentDoc;
    const from = source;
    if (busy || moving || !doc || !from?.path) return;
    const now = await platform.fileOrigin(from.path);
    if (!now || !origin || sameOrigin(origin, now)) return;
    const bytes = await platform.readFile(from.path).catch(() => null);
    if (!bytes || currentDoc !== doc || source !== from || busy) return;
    if (!(await reopen({ ...from, bytes, origin: now })) && currentDoc === doc) leaveFile();
  }

  /* Opens `from` in the place of the document, where the reader was. False
     where the document has changes, also in a cell that is still open: it stays. */
  async function reopen(from: Source): Promise<boolean> {
    const doc = currentDoc;
    const position = currentFrame && (await ask('getPosition').catch(() => null));
    if (currentDoc !== doc || dirty()) return false;
    if (canEdit && currentFrame && !(await holdStill())) return false;
    if (currentDoc !== doc) return false;
    await openSafely(from, savePassword, parents);
    if (currentDoc && source === from) positionOnReady = position;
    return true;
  }

  function sayChanged() {
    showAlert(`${source!.name} has changed since then. Save a copy to keep both.`, 'warn', [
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
    if (!currentDoc || !source) return;
    const doc = currentDoc;
    showAlert(null);
    let printDoc: OpenDocument | null = null;
    try {
      const bytes = dirty() || !source.bytes ? (await alone(currentBytes))!.bytes : source.bytes.slice();
      if (dropped) {
        await renderAgain().catch((e) => console.warn(e));
        // else the new page says it, once it is ready
        if (behind) showDropped();
      }
      const enums = backend.enums();
      printDoc = await backend.open(bytes, {
        lazyLayout: false,
        editable: false,
        textDocumentMargin: true,
        spreadsheetCellLimit: SHEET_CELL_BUDGET,
        spreadsheetLimit: SHEET_LIMIT,
        colorScheme: enums.HtmlColorScheme.light,
        name: source.name,
      });
      if (encrypted && (await printDoc.isPasswordEncrypted())) await printDoc.decrypt(savePassword ?? '');
      // Of a workbook, only the sheet shown.
      const views = await printDoc.listViews();
      const view =
        views.find((v) => v.name === (sheetNames[pageIndex] ?? 'document') && (!spreadsheet || v.name !== 'document')) ??
        views.find((v) => v.name === 'document') ??
        views[0];
      const html = (await printDoc.render(view.index)).html;
      await platform.startPrint(source.name, withoutScripts(html));
    } catch (e: any) {
      if (currentDoc === doc) showAlert(`${source.name} could not be printed: ${e?.message ?? e}`);
    } finally {
      void printDoc?.close().catch(() => {});
      paintChrome();
    }
  }

  /* Renders the open document again, for a new colour scheme. */
  async function reload() {
    if (!source || !currentDoc || moving) return;
    const doc = currentDoc;
    if ((await reopen({ ...source, origin })) || currentDoc !== doc) return;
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

  penBtn.addEventListener('click', () => setMode(!modeOn));
  saveBtn.addEventListener('click', () => void saveDocument());
  printBtn.addEventListener('click', () => void print());

  // The selection is in the frame, so the frame keeps the focus.
  keepFocus(
    ...styleBtns,
    ...sizeStepBtns,
    ...groupBtns,
    backBtn,
    ...alignBtns,
    ...structureBtns,
    ...slideBtns,
    ...drawBtns,
    ...toolBtns,
    ...indentBtns,
    restartBtn,
    ...insertBtns,
    ...undoBtns,
    ...redoBtns,
  );
  for (const b of styleBtns) b.addEventListener('click', () => call('editing.toggle', b.dataset.viewerStyle));
  fontSelect.addEventListener('change', () => {
    if (fontSelect.value) format({ font: fontSelect.value });
  });
  // An item of a list moves by a level, any other paragraph by half an inch.
  for (const b of indentBtns) {
    b.addEventListener('click', () => call('editing.shiftIndent', Number(b.dataset.viewerIndent) < 0));
  }

  /* The pen stays on until it is pressed again. The page does not say which
     tool is armed, so it is asked after each press. */
  async function arm(tool: 'pen' | 'eraser' | null) {
    if (tool === 'pen') call('editing.setPen', { color: colours.colourOf('pen'), width: `${INK_WIDTH}pt` });
    call('editing.setTool', tool);
    drawing = await ask('editing.getTool').catch(() => null);
    paintChrome();
  }
  for (const b of drawBtns) {
    const tool = b.dataset.viewerDraw as 'pen' | 'eraser';
    b.addEventListener('click', () => inTurn(() => arm(drawing === tool ? null : tool)));
  }
  labelSelect.addEventListener('change', () => {
    if (labelSelect.value) format({ listLabel: JSON.parse(labelSelect.value) });
  });
  // A second press lets the item count on from the list before it.
  restartBtn.addEventListener('click', () => {
    const on = restartBtn.getAttribute('aria-pressed') === 'true';
    format({ listStart: on ? null : 1 });
  });

  /* Runs `insert` if the text has a caret to put something at. If not, the pen
     goes down, as it takes the caret away, and a message asks for one. A slide
     and a drawing take a picture without a caret. */
  async function atTheCaret(insert: () => void, what?: string) {
    const free = gestures.includes('insertSlide') || (isDrawing && what === 'picture');
    if (!free && !(await question({ odrViewer: true, type: 'hasCaret' }))) {
      if (drawing) await arm(null);
      showAlert('Put the cursor in the text first.', 'warn');
      return;
    }
    insert();
  }

  for (const b of insertBtns) {
    b.addEventListener('click', () => {
      const what = b.dataset.viewerInsert;
      if (what === 'comment' && comment.isOpen()) return comment.close();
      inTurn(() =>
        atTheCaret(() => {
          if (what === 'picture') imageInput.click();
          else if (what === 'comment') comment.open();
          else call('editing.insertTable', { rows: 3, columns: 3 });
        }, what),
      );
    });
  }
  imageInput.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    imageInput.value = '';
    if (file) void insertPicture(file);
  });
  /** Whether the pages, slides or sheets can be changed now. */
  function canChangeParts() {
    if (!modeOn) return false;
    if (partKind === 'page') return canMark && canArrange;
    if (partKind === 'slide') return canEdit && slideLayouts.length > 0;
    return partKind === 'sheet' && canEdit && sheetEdits;
  }

  /* The file in a second decode, with the changes so far where `edited`. */
  async function decodeAgain(options: OpenOptions, edited: boolean) {
    const logs = edited ? await changes() : [];
    if (!opened) return null;
    const { hostOrigin, pageLayout, textScale, ...shown } = opened.options;
    const config = { ...shown, ...options };
    const doc = logBase ? await backend.open(logBase.slice(), config) : await backend.create(opened.blank!, config);
    try {
      if (await doc.isPasswordEncrypted()) await doc.decrypt(savePassword ?? '');
      for (const log of logs) await applyLog(doc, log);
      return doc;
    } catch (e) {
      void doc.close().catch(() => {});
      throw e;
    }
  }

  presentBtn.addEventListener('click', () => present(true));
  presentStopBtn.addEventListener('click', () => present(false));
  // Escape leaves the full screen, and the page does not see the key.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && presenting) present(false);
  }, { signal });

  for (const b of alignBtns) {
    b.addEventListener('click', () => {
      const off = sheet && b.getAttribute('aria-pressed') === 'true';
      format({ align: off ? null : b.dataset.viewerAlign });
    });
  }
  for (const b of structureBtns) {
    b.addEventListener('click', () => {
      const edit = b.dataset.viewerStructureCall ?? '';
      const where = b.dataset.viewerStructureWhere;
      if (!sheet) call(`editing.${TABLE_EDITS[edit]}`, { after: where === 'below' || where === 'right' });
      else if (where) call(`editing.${edit}`, where);
      else call(`editing.${edit}`);
    });
  }

  /** The layout picked for a new slide. */
  function slideLayout() {
    return Number(layoutSelect.value) || 0;
  }

  /* The page takes the slide the caret is in, or else the one shown. */
  async function moveSlide(by: number) {
    const [at, count] = await Promise.all([ask('editing.currentSlide'), ask('getPageCount')]);
    // Past either end is no move, and no refusal either.
    if (at !== null && at + by >= 0 && at + by < count) call('editing.moveSlide', { by });
  }
  for (const b of slideBtns) {
    b.addEventListener('click', () => {
      const edit = b.dataset.viewerSlideCall;
      if (edit === 'moveSlide') inTurn(() => moveSlide(Number(b.dataset.viewerSlideStep) || 0));
      else if (edit === 'insertSlide') call('editing.insertSlide', { layout: slideLayout() });
      else call(`editing.${edit}`, {});
    });
  }

  async function moveSheet(step: number) {
    const to = (await ask('getPage')) + step;
    if (to >= 0 && to < sheetNames.length) call('editing.moveSheet', { index: to });
  }
  sizeSelect.addEventListener('change', () => {
    if (sizeSelect.value) format({ size: sizeSelect.value });
  });
  for (const b of sizeStepBtns) b.addEventListener('click', () => stepSize(Number(b.dataset.viewerSizeStep)));
  for (const b of groupBtns) {
    b.addEventListener('click', (e) => openStripGroup(b.dataset.viewerGroup ?? null, e.detail === 0));
  }
  backBtn.addEventListener('click', (e) => openStripGroup(null, e.detail === 0));
  new ResizeObserver(() => layoutStrip()).observe(tools);
  for (const b of toolBtns) b.addEventListener('click', () => pressMark(b.dataset.viewerTool ?? 'highlight'));

  for (const b of undoBtns) b.addEventListener('click', () => call(canMark ? 'annotation.undo' : 'editing.undo'));
  for (const b of redoBtns) b.addEventListener('click', () => call(canMark ? 'annotation.redo' : 'editing.redo'));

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
        if (canEdit || canMark) setMode(!modeOn);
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
  async function smokeCheckpoint(password: string | null) {
    const about = { name: source!.name, path: null, origin: null, position: null };
    const marks = canMark ? await ask('annotation.getAnnotations') : null;
    const { bytes } = await makeCheckpoint({
      base: logBase,
      blank: opened?.blank,
      edits: [],
      done: 0,
      marks,
      password: encrypted ? (password ?? '') : null,
      about,
    });
    const id = `smoke${Date.now()}`;
    await platform.keepCheckpoint({ ...about, id, time: Date.now() }, bytes);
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
    focus: () => currentFrame?.focus(),
    setDarken(on: boolean) {
      darken = on;
      void reload();
    },
    /** The document goes out of sight, and with it what lies over the window. */
    hide() {
      signature.close();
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
      if (restoring || (dirty() && !discarded)) autosave.leave();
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
        if (!currentDoc) throw new Error(trail.join(' > '));
        await Promise.race([
          ready,
          new Promise((_, reject) => setTimeout(() => reject(new Error('the frame did not report')), 30000)),
        ]);
        readyHook = null;
      };
      await shown(async () => openSafely({ bytes: await platform.readFile(path), name: platform.baseName(path), path }, password));
      const names = (sheetNames.length ? sheetNames : ['document']).join('|');
      // An archive opens its first entry as a click on it does, and goes back.
      let entry = '';
      if (isArchive && currentDoc) {
        const listing = new DOMParser().parseFromString((await currentDoc.render(0)).html, 'text/html');
        const first = listing.querySelector('.odr-files-name a[href]')?.getAttribute('href');
        if (!first) throw new Error('the archive lists no entry');
        const archive = source?.name;
        await shown(() => openEntry(first, false, ''));
        if (parents.at(-1)?.name !== archive) throw new Error(`${first} did not open: ${trail.at(-1)}`);
        entry = ` entry=${source?.name}`;
        await shown(openParent);
        if (source?.name !== archive || parents.length) throw new Error('the way back did not reach the archive');
      }
      let saved = '';
      // Only a document that the window would save.
      if (saveTo && (canEdit || canMark)) {
        const { bytes } = await currentBytes();
        await platform.writeFile(saveTo, bytes);
        const back = await platform.readFile(saveTo);
        if (back.length !== bytes.length) throw new Error(`wrote ${bytes.length} bytes, read ${back.length}`);
        saved = ` saved=${bytes.length}B`;
        if (encrypted) {
          const copy = await backend.open(back, {});
          if (!(await copy.isPasswordEncrypted())) throw new Error('the copy has no password');
          await copy.decrypt(password ?? '');
          await copy.close();
          saved += ' encrypted';
        }
        saved += await smokeCheckpoint(password);
      }
      return `${source?.name}: views=[${names}] editable=${canEdit} markable=${canMark} searchable=${search.isOffered()} engine=${backend.version() || __ODR_VERSION__}${entry}${saved}`;
    },
  };
}
