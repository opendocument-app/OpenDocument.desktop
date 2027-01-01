/*
  The one interface between the user interface and the core. The viewer calls
  only this, so the engine behind it can change: today the WebAssembly build
  in a worker, later perhaps the native core as a sidecar process.

  Every call is async, because no engine answers on the main thread.
*/
import type {
  Content,
  EnumTables,
  FileTypeInfo,
  HtmlConfig,
  OpenOptions,
  PdfPermissions,
  Recalculation,
  RefusedEdit,
  Rendered,
  View,
} from '@opendocument/odr-core';

export type {
  Content,
  EnumTables,
  FileTypeInfo,
  HtmlConfig,
  OpenOptions,
  PdfPermissions,
  Recalculation,
  RefusedEdit,
  Rendered,
  View,
};

/** An error of the engine. `name` is the C++ exception type, such as `WrongPassword`. */
export class EngineError extends Error {
  constructor(
    name: string,
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = name;
  }
}

export interface Backend {
  /** Starts the engine. The other calls wait for it. */
  load(): Promise<void>;
  /** The version of the engine. */
  version(): string;
  enums(): EnumTables;
  fileTypes(): FileTypeInfo[];
  /** The types that the bytes can be, the most specific last. The name tells
      markdown from plain text. */
  detect(bytes: Uint8Array, name?: string): Promise<number[]>;
  /** Takes the bytes: the caller must not use them after the call. */
  open(bytes: Uint8Array, options: OpenOptions): Promise<OpenDocument>;
  create(fileType: number, config: HtmlConfig): Promise<OpenDocument>;
  /** Drops the engine with its documents. The next `load` starts it again. */
  stop(): void;
}

/** A document that the engine holds open. */
export interface OpenDocument {
  /** After a `decrypt`, the type inside. */
  readonly fileType: number;
  isPasswordEncrypted(): Promise<boolean>;
  /** Throws `WrongPassword` for a wrong password. */
  decrypt(password: string): Promise<void>;
  /** What the document is now: after a decrypt, the type inside. Has
      `documentType`, such as `spreadsheet`, for a document file. */
  meta(): Promise<Record<string, unknown>>;
  /** What of it can be changed and written back, as an `EditableContent`. */
  editableContent(): Promise<number>;
  /** What an encrypted pdf allows; null for a pdf without an encryption. */
  permissions(): Promise<PdfPermissions | null>;
  /** Renders with `config` from now on, in place of the options it opened with.
      The edits stay. */
  configure(config: HtmlConfig): Promise<void>;
  listViews(): Promise<View[]>;
  render(index: number): Promise<Rendered>;
  /** A file inside the document by its path, such as an entry of an archive.
      Throws `FileNotFound` for a path it does not hold. */
  read(path: string): Promise<Content>;
  /** Applies the operation log of the rendered page, a JSON string, and gives
      the operations it left out. A refused one that only sets a property or a
      cell is left out alone, and any other with all that follow. */
  editFitting(operations: string): Promise<RefusedEdit[]>;
  recalculate(): Promise<Recalculation>;
  /** The file with its edits, encrypted where there is a password. */
  save(password: string | null): Promise<Uint8Array>;
  /** The pdf with the marks of the rendered page, a JSON string. */
  annotate(annotations: string): Promise<Uint8Array>;
  /** Nobody waits for it, and an engine that stopped has closed it already. */
  close(): void;
}
