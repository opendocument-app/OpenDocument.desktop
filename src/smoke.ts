/*
  The smoke mode, for a check of a build: opens a file and goes through the
  window as a user does, by its controls and its menu. It reports one line, and
  the app exits. `test/smoke.mjs` runs it for each document.
*/
import { WasmBackend } from './core/wasm-backend';
import { errorText } from './errors';
import { baseName } from './file-names';
import * as platform from './platform';
import { makeCheckpoint } from './viewer/checkpoint';
import type { startShell } from './viewer/shell';

type Shell = ReturnType<typeof startShell>;
type Smoke = NonNullable<Awaited<ReturnType<typeof platform.smokePath>>>;

/** How long one step may take. */
const PATIENCE = 30_000;

const NO_MARKS = JSON.stringify({ version: 2, annotations: [] });

/* The pane in front: a document, or the start screen. */
const front = () => document.querySelector<HTMLElement>('[data-active]')!;
const find = <T extends HTMLElement = HTMLElement>(name: string) => front().querySelector<T>(`[data-viewer-${name}]`);
const text = (name: string) => find(name)?.textContent?.trim() ?? '';
const shows = (name: string) => find(name)?.closest('[hidden]') === null;
/** What the window says to the reader now. */
const messages = () => ['status', 'hint', 'alert'].filter(shows).map(text);
/** The page lists the entries of an archive. */
const isArchive = () => front().querySelector('iframe')!.srcdoc.includes('odr-files-name');
/** The start screen is a pane too. */
const documents = () => document.querySelectorAll('[data-pane]').length - 1;

async function waitFor(what: string, test: () => boolean | Promise<boolean>) {
  const end = Date.now() + PATIENCE;
  while (!(await test())) {
    // A document that does not open goes, and the start screen says why.
    if (!documents() || Date.now() > end) {
      throw new Error([`${what} did not happen`, ...messages()].filter(Boolean).join(' | '));
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** The page of `name` reported in: the zoom shows only then. */
const shown = (name: string) => waitFor(`${name} on the screen`, () => text('filename') === name && shows('zoom'));

/* An archive opens its first entry as a click on it does, and goes back. */
async function tryEntry(archive: string) {
  const frame = front().querySelector('iframe')!;
  const listing = new DOMParser().parseFromString(frame.srcdoc, 'text/html');
  const path = listing.querySelector('.odr-files-name a[href]')?.getAttribute('href');
  if (!path) throw new Error('the archive lists no entry');
  // No script reaches into the frame, so this says what its page would say.
  const data = JSON.stringify({ type: 'linkPress', detail: { kind: 'entry', href: path, save: false, name: null } });
  window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data }));
  const name = baseName(path);
  await shown(name);
  if (!shows('up')) throw new Error('no way back to the archive');
  find('up')!.click();
  await shown(archive);
  if (shows('up')) throw new Error('the way back did not reach the archive');
  return ` entry=${name}`;
}

/* Saves over the file, and reads it back. */
async function trySave(shell: Shell, engine: WasmBackend, { path, password }: Smoke) {
  const before = await platform.fileStamp(path);
  shell.menu('save');
  await waitFor('the save', async () => {
    const now = await platform.fileStamp(path);
    return now !== null && now.modified !== before?.modified;
  });
  const bytes = await platform.readFile(path);
  const copy = await engine.open(bytes.slice(), { name: baseName(path) });
  if ((await copy.isPasswordEncrypted()) !== (password !== null)) throw new Error('the copy has another protection');
  if (password !== null) await copy.decrypt(password);
  copy.close();
  return bytes;
}

/* A checkpoint goes to the disk, comes back and goes. */
async function tryCheckpoint(engine: WasmBackend, name: string, base: Uint8Array, password: string | null) {
  const marks = shows('pen-mark') ? NO_MARKS : null;
  const { bytes } = await makeCheckpoint(engine, { name, base, blank: undefined, logs: [], applied: 0, marks, password });
  const id = `smoke${Date.now()}`;
  const isListed = async () => (await platform.checkpoints()).some((c) => c.id === id);
  await platform.keepCheckpoint({ id, name, path: null, origin: null, position: null, time: Date.now() }, bytes);
  if (!(await isListed())) throw new Error('the checkpoint is not listed');
  const back = await platform.checkpointBytes(id);
  if (back.length !== bytes.length) throw new Error('the checkpoint did not come back');
  if (!(await platform.holdCheckpoint(id))) throw new Error('the checkpoint is not free');
  await platform.dropCheckpoint(id);
  if (await isListed()) throw new Error('the checkpoint did not go');
  return bytes.length;
}

/* A second document opens, and the first one stays as it was. */
async function trySecond(shell: Shell) {
  const first = front().querySelector('iframe');
  shell.menu('new-odt');
  await shown('Untitled.odt');
  shell.menu('previous-tab');
  if (documents() !== 2 || front().querySelector('iframe') !== first) throw new Error('two documents do not stay open');
}

async function tryAll(shell: Shell, smoke: Smoke) {
  const { path, save, password } = smoke;
  const name = baseName(path);
  await shell.receive([{ type: 'file', path }]);
  if (password !== null) {
    await waitFor('the question for the password', () => shows('password'));
    find<HTMLInputElement>('password-input')!.value = password;
    find<HTMLFormElement>('password')!.requestSubmit();
  }
  await shown(name);
  const tabs = shows('sheets') ? [...find('sheet-list')!.children].map((tab) => tab.textContent) : [];
  const [editable, markable] = [shows('pen-edit'), shows('pen-mark')];
  let report = `${name}: sheets=[${tabs.join('|')}] editable=${editable} markable=${markable} searchable=${shows('find-open')}`;

  const engine = new WasmBackend();
  await engine.load();
  report += ` engine=${engine.version() || __ODR_VERSION__}`;
  if (isArchive()) report += await tryEntry(name);
  // Only a document that the window would save.
  if (save && (editable || markable)) {
    const saved = await trySave(shell, engine, smoke);
    report += ` saved=${saved.length}B kept=${await tryCheckpoint(engine, name, saved, password)}B`;
  }
  engine.stop();
  await trySecond(shell);
  return report;
}

export async function runSmoke(shell: Shell, smoke: Smoke) {
  const errors: string[] = [];
  window.addEventListener('error', (e) => errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.message ?? e.reason)));
  try {
    await platform.smokeReport(true, await tryAll(shell, smoke));
  } catch (e) {
    await platform.smokeReport(false, [errorText(e), ...errors].join(' | '));
  }
}
