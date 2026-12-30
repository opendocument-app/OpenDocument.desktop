/*
  The rendered document, as the parts of the viewer see it. They call `odr.*`
  in it, and know nothing of the frame around it.
*/

export interface Page {
  /** Calls `odr.<name>`, without an answer. */
  call(name: string, ...args: unknown[]): void;
  /** Calls `odr.<name>` for its answer. Fails where the document closes first. */
  ask(name: string, ...args: unknown[]): Promise<any>;
  focus(): void;
}
