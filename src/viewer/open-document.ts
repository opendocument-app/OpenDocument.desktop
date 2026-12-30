/*
  Opens a file in the engine: finds its type, asks for its password, and says
  what may be done with it. What shows on the screen is the viewer's part.
*/
import { errorName, errorText } from '../errors';
import type { Backend, OpenDocument, OpenOptions } from '../core/backend';
import type { PartKind } from './parts';

/*
  The most cells that one sheet writes. The markup of a sheet goes into
  `srcdoc` as one string, so a big sheet costs memory and time before
  anything paints. A styled cell is about 226 bytes, so this is about 45 MB.
  Android caps at 100,000 rows and 500 columns, and that cap applies too.
*/
export const SHEET_CAPS = {
  spreadsheetCellLimit: 200_000,
  spreadsheetLimit: { rows: 100_000, columns: 500 },
};

/** What may be done with a document. */
export interface Rights {
  edit: boolean;
  /** A pdf takes marks. */
  mark: boolean;
  /** The pages of a pdf can be moved, turned, added and removed. Its
      permissions can refuse that and still take marks. */
  arrange: boolean;
  /** It has a slide show. */
  present: boolean;
}

export const NO_RIGHTS: Rights = { edit: false, mark: false, arrange: false, present: false };

export interface OpenedDocument {
  doc: OpenDocument;
  /** How it opened, for a second decode: from the bytes, or as a new one of the
      type `blank`. */
  base: Uint8Array | null;
  blank: number | undefined;
  options: OpenOptions;
  /** Null for a document without one. */
  password: string | null;
  mimeType: string | undefined;
  /** Its entries open from its list. */
  archive: boolean;
  isDrawing: boolean;
  /** What the overview lists; null for a document without parts. */
  partKind: PartKind | null;
  rights: Rights;
}

export interface OpenRequest {
  name: string;
  /** Null for a new document of the type that the name states. */
  bytes: Uint8Array | null;
  /** The password from an earlier open of the same file. */
  password: string | null;
  /** The document follows the dark mode of the system. */
  darken: boolean;
  textScale: number;
}

export interface OpenHost {
  /** Says what goes on, and lets that paint before a long call. */
  busy(message: string): Promise<void>;
  askPassword(wrong: boolean): Promise<string>;
}

/** Why a document does not open, for the user to read. */
export class OpenError extends Error {
  constructor(
    message: string,
    readonly detail: string,
  ) {
    super(message);
  }
}

/** The error of the engine about the file `name`, in words for the user. */
export function openErrorOf(e: unknown, name: string) {
  switch (errorName(e)) {
    case 'UnsupportedFileType':
    case 'UnknownFileType':
      return new OpenError(`${name} is not a format we can open`, 'Try an ODT, DOCX, XLSX, PPTX or PDF file.');
    case 'FileEncrypted':
      return new OpenError(`${name} is password-protected`, 'Open it again, and type its password.');
    case 'FileNotFound':
    case 'NoDocumentFile':
      return new OpenError(`${name} could not be read`, 'The file looks empty or truncated.');
    default:
      return new OpenError(`${name} could not be opened`, errorText(e));
  }
}

export function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

type TypeInfo = ReturnType<Backend['fileTypes']>[number];

const typeInfo = (engine: Backend, fileType: number | undefined) =>
  engine.fileTypes().find((t) => t.fileType === fileType);

/** The type a file name states by its ending, of those with the capability `can`. */
const typeNamed = (engine: Backend, name: string, can: 'translateHtml' | 'create') =>
  engine.fileTypes().find((t) => t.capabilities?.[can] && t.extensions?.includes(extensionOf(name)));

/** The type of the bytes. The name tells markdown from plain text. */
export async function detectType(engine: Backend, bytes: Uint8Array, name: string) {
  try {
    return typeInfo(engine, (await engine.detect(bytes, name)).at(-1));
  } catch {
    return undefined;
  }
}

/** Whether a checkpoint is still of the type it was made of. A damaged one can
    pass as plain text. Edits can turn a csv into plain text, so any text will do
    for a text. */
export function isStill(engine: Backend, mimeType: string | undefined, now: string | undefined) {
  if (!mimeType || now === mimeType) return true;
  const text = engine.enums().FileCategory.text;
  const isText = (type: string | undefined) =>
    engine.fileTypes().some((t) => t.category === text && t.mimeTypes?.[0] === type);
  return isText(now) && isText(mimeType);
}

const isEditable = (info: TypeInfo | undefined) => Boolean(info?.capabilities?.edit && info?.capabilities?.save);

function isWorkbook(engine: Backend, info: TypeInfo | undefined) {
  return info !== undefined && info.documentType === engine.enums().DocumentType?.spreadsheet;
}

function optionsFor(engine: Backend, info: TypeInfo | undefined, { name, darken, textScale }: OpenRequest) {
  const enums = engine.enums();
  const options: OpenOptions = {
    lazyLayout: true,
    editable: isEditable(info),
    editingScope: enums.HtmlEditingScope.document,
    ...SHEET_CAPS,
    textDocumentMargin: true,
    hostOrigin: location.origin,
    pdfAnnotationMarkOnSelection: true,
    pdfEnforcePermissions: true,
    colorScheme:
      darken && info?.capabilities?.colorScheme ? enums.HtmlColorScheme.system : enums.HtmlColorScheme.light,
    name,
  };
  // A workbook shows one sheet at a time, under the tabs.
  const single = enums.HtmlPageLayout?.single;
  if (isWorkbook(engine, info) && single !== undefined) options.pageLayout = single;
  // A text document opens at the size the reader picked last, so it is laid
  // out once. Other formats have no text size and ignore it.
  if (textScale !== 1) options.textScale = textScale;
  return options;
}

/** Fails with an `OpenError` where the file is at fault, and with the reason of
    `signal` once that is aborted. The document is closed then. */
export async function openDocument(
  engine: Backend,
  request: OpenRequest,
  signal: AbortSignal,
  host: OpenHost,
): Promise<OpenedDocument> {
  const { name, bytes } = request;
  const busy = async (message: string) => {
    await host.busy(message);
    signal.throwIfAborted();
  };

  void host.busy('Starting the engine…');
  try {
    await engine.load();
  } catch (e) {
    const detail = [errorName(e), errorText(e)].filter(Boolean).join(': ');
    throw new OpenError('The engine could not start', detail);
  }
  signal.throwIfAborted();
  await busy(`Opening ${name}…`);

  // Only to look the type up: `open` detects for itself, from the same bytes
  // and name.
  let info = bytes ? await detectType(engine, bytes, name) : typeNamed(engine, name, 'create');
  signal.throwIfAborted();
  const blank = bytes ? undefined : info?.fileType;
  // An encrypted Office file does not say what is inside, so its name does
  // until the password opens it.
  if (info?.capabilities?.decrypt && !info.capabilities.translateHtml) {
    info = typeNamed(engine, name, 'translateHtml') ?? info;
  }

  let options = optionsFor(engine, info, request);
  let doc: OpenDocument | null = null;
  try {
    doc = await decode(engine, request, blank, options);
    signal.throwIfAborted();
    const password = await unlock(doc, request, { ...host, busy });
    signal.throwIfAborted();
    // The name said something else than what is inside, so the file opens again
    // with the options for that.
    if (password !== null && doc.fileType !== info?.fileType) {
      info = typeInfo(engine, doc.fileType);
      options = optionsFor(engine, info, request);
      void doc.close().catch(() => {});
      doc = await engine.open(bytes!.slice(), options);
      await doc.decrypt(password);
    }
    const documentType = (await doc.meta().catch(() => ({}) as Record<string, unknown>)).documentType;
    const present = documentType === 'presentation';
    const pages = Boolean(info?.capabilities?.annotate);
    const rights = { ...(await rightsOf(doc, info, password !== null)), present };
    signal.throwIfAborted();
    return {
      doc,
      base: bytes,
      blank,
      options,
      password,
      mimeType: info?.mimeTypes?.[0],
      archive: info?.category === engine.enums().FileCategory.archive,
      isDrawing: documentType === 'drawing',
      partKind: pages ? 'page' : present ? 'slide' : isWorkbook(engine, info) ? 'sheet' : null,
      rights,
    };
  } catch (e) {
    void doc?.close().catch(() => {});
    throw e;
  }
}

async function decode(engine: Backend, { bytes, name }: OpenRequest, blank: number | undefined, options: OpenOptions) {
  try {
    // The engine takes its own copy, and the window keeps these bytes for a
    // print and for a render again.
    if (bytes) return await engine.open(bytes.slice(), options);
    if (blank === undefined) throw new Error('This engine cannot make that type of document.');
    return await engine.create(blank, options);
  } catch (e) {
    throw openErrorOf(e, name);
  }
}

/* Decrypts the document, and gives the password that did. Null for one without. */
async function unlock(doc: OpenDocument, { name, password }: OpenRequest, { busy, askPassword }: OpenHost) {
  if (!(await doc.isPasswordEncrypted())) return null;
  let known = password;
  for (let wrong = false; ; wrong = true) {
    const answer = known ?? (await askPassword(wrong));
    known = null;
    await busy(`Decrypting ${name}…`);
    try {
      await doc.decrypt(answer);
      return answer;
    } catch (e) {
      if (errorName(e) !== 'WrongPassword') throw openErrorOf(e, name);
    }
  }
}

async function rightsOf(doc: OpenDocument, info: TypeInfo | undefined, encrypted: boolean) {
  const holds = async (question: () => Promise<boolean>) => {
    try {
      return (await question()) === true;
    } catch {
      return false;
    }
  };
  const edit = isEditable(info) && (await holds(async () => (await doc.isEditable()) && (await doc.isSavable(encrypted))));
  const mark =
    Boolean(info?.capabilities?.annotate) &&
    (await holds(async () => (await doc.isAnnotatable()) && (await doc.permissions())?.modifyAnnotations !== false));
  // Either permission lets a reader rearrange the pages.
  const arrange =
    mark &&
    (await holds(async () => {
      const allowed = await doc.permissions();
      return !allowed || allowed.assemble || allowed.modifyContents;
    }));
  return { edit, mark, arrange };
}
