/*
  The `Backend` over the WebAssembly core in a worker. See `wasm-worker.ts`.
*/
import {
  EngineError,
  type Backend,
  type Content,
  type EnumTables,
  type FileTypeInfo,
  type HtmlConfig,
  type OpenDocument,
  type OpenOptions,
  type PdfPermissions,
  type Recalculation,
  type Rendered,
  type View,
} from './backend';
import type { DocumentCall, EngineRequest } from './wasm-worker';

export class WasmBackend implements Backend {
  private worker: Worker | null = null;
  private calls = new Map<number, { resolve: (result: never) => void; reject: (e: Error) => void }>();
  private nextCall = 1;
  private loading: Promise<void> | null = null;
  private info: { version: string; enums: EnumTables; fileTypes: FileTypeInfo[] } | null = null;

  private start() {
    const worker = new Worker(new URL('./wasm-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent) => {
      const { id, ok, result, error } = event.data;
      const call = this.calls.get(id);
      this.calls.delete(id);
      if (!call) return;
      if (ok) call.resolve(result as never);
      else call.reject(new EngineError(error.name, error.message, error.code));
    };
    worker.onerror = (event) => {
      // A worker that fails to start answers nothing. Fail every open call.
      const error = new EngineError('WorkerError', event.message || 'The engine stopped.');
      for (const call of this.calls.values()) call.reject(error);
      this.calls.clear();
    };
    return worker;
  }

  call<T>(message: EngineRequest, transfer: Transferable[] = []): Promise<T> {
    this.worker ??= this.start();
    const id = this.nextCall++;
    return new Promise<T>((resolve, reject) => {
      this.calls.set(id, { resolve, reject });
      this.worker!.postMessage({ ...message, id }, transfer);
    });
  }

  /** A call about a document. It went with its worker, so it starts no other. */
  callOpen<T>(worker: Worker | null, message: EngineRequest): Promise<T> {
    if (worker === this.worker) return this.call<T>(message);
    return Promise.reject(new EngineError('Closed', 'The engine was stopped.'));
  }

  load(): Promise<void> {
    this.loading ??= this.loadWorker();
    return this.loading;
  }

  private async loadWorker() {
    const loaded = this.call<typeof this.info>({ op: 'load' });
    const worker = this.worker;
    try {
      this.info = await loaded;
    } catch (e) {
      // A worker that did not start never will, so the next `load` gets a new one.
      if (this.worker === worker) this.stop();
      throw e;
    }
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    this.loading = null;
    for (const call of this.calls.values()) call.reject(new EngineError('Closed', 'The engine was stopped.'));
    this.calls.clear();
  }

  private loaded() {
    if (!this.info) throw new Error('The engine is not loaded.');
    return this.info;
  }

  version() {
    return this.loaded().version;
  }

  enums() {
    return this.loaded().enums;
  }

  fileTypes() {
    return this.loaded().fileTypes;
  }

  detect(bytes: Uint8Array, name?: string) {
    // A copy, because the caller keeps its bytes.
    return this.call<number[]>({ op: 'detect', bytes: bytes.slice(), name });
  }

  async open(bytes: Uint8Array, options: OpenOptions): Promise<OpenDocument> {
    const { handle, fileType } = await this.call<{ handle: number; fileType: number }>(
      { op: 'open', bytes, options },
      [bytes.buffer as ArrayBuffer],
    );
    return new WasmDocument(this, this.worker, handle, fileType);
  }

  async create(fileType: number, config: HtmlConfig): Promise<OpenDocument> {
    const created = await this.call<{ handle: number; fileType: number }>({ op: 'create', fileType, config });
    return new WasmDocument(this, this.worker, created.handle, created.fileType);
  }
}

class WasmDocument implements OpenDocument {
  constructor(
    private backend: WasmBackend,
    private worker: Worker | null,
    private handle: number,
    public fileType: number,
  ) {}

  private call<T>(method: DocumentCall, ...args: unknown[]) {
    return this.backend.callOpen<T>(this.worker, { op: 'call', handle: this.handle, method, args });
  }

  isPasswordEncrypted() {
    return this.call<boolean>('isPasswordEncrypted');
  }
  async decrypt(password: string) {
    this.fileType = await this.call<number>('decrypt', password);
  }
  meta() {
    return this.call<Record<string, unknown>>('meta');
  }
  isEditable() {
    return this.call<boolean>('isEditable');
  }
  isSavable(encrypted: boolean) {
    return this.call<boolean>('isSavable', encrypted);
  }
  isAnnotatable() {
    return this.call<boolean>('isAnnotatable');
  }
  permissions() {
    return this.call<PdfPermissions | null>('permissions');
  }
  listViews() {
    return this.call<View[]>('listViews');
  }
  render(index: number) {
    return this.call<Rendered>('render', index);
  }
  read(path: string) {
    return this.call<Content>('read', path);
  }
  edit(operations: string) {
    return this.call<void>('edit', operations);
  }
  recalculate() {
    return this.call<Recalculation>('recalculate');
  }
  save(password?: string) {
    return password === undefined ? this.call<Uint8Array>('save') : this.call<Uint8Array>('save', password);
  }
  annotate(annotations: string) {
    return this.call<Uint8Array>('annotate', annotations);
  }
  close() {
    return this.backend.callOpen<void>(this.worker, { op: 'close', handle: this.handle });
  }
}
