/*
  The frame of the rendered document, and the talk with it.

  The frame runs the scripts of the renderer and `frame-bridge.js`, and nothing
  else of ours. It is sandboxed without `allow-same-origin`, so this side never
  touches its DOM: every command goes over `postMessage`, and every answer
  comes back the same way. The renderer posts JSON strings of `{type, detail}`,
  as it is rendered with `hostOrigin`, and the bridge posts objects.

  A document can hold anything, so what the bridge says is checked here.
*/
import bridgeSource from './frame-bridge.js?raw';
import type { Page, PageEvent } from './page';

/** The time a page has for an answer. */
const ANSWER_MS = 5000;

export interface FrameEvents {
  /** The page tells something by itself. */
  told(event: PageEvent): void;
  /** The page handed its changes over, and does not have them any more. */
  taken(log: string): void;
  /** The focus went into the page. */
  focus(): void;
  press(): void;
  escape(): void;
  find(): void;
  /** Ctrl+Tab, and back with Shift. */
  next(step: 1 | -1): void;
  /** The caret went into a table of a text, or out of it. */
  table(inside: boolean): void;
  link(href: string): void;
  /** An entry of an archive, to open or to save as `name`. */
  entry(path: string, save: boolean, name: string): void;
}

interface Answer {
  value?: unknown;
  error?: string;
}

export type DocumentFrame = ReturnType<typeof createDocumentFrame>;

/* The bridge goes after the scripts of the renderer, at the end of the body. */
function withBridge(html: string) {
  const script = `<script>${bridgeSource}</script>`;
  const end = html.lastIndexOf('</body>');
  return end < 0 ? html + script : html.slice(0, end) + script + html.slice(end);
}

export function createDocumentFrame(box: HTMLElement, signal: AbortSignal, on: FrameEvents) {
  let current: HTMLIFrameElement | null = null;

  /** Answers the page owes, by the id of the question. */
  const asks = new Map<number, (answer: Answer) => void>();
  let nextAsk = 1;

  /* `*` because the frame has no origin to name. */
  function post(message: Record<string, unknown>) {
    current?.contentWindow?.postMessage(message, '*');
  }

  /* A page that never answers fails the question, rather than hanging the
     button that waits on it. */
  function question<T>(message: Record<string, unknown>): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = nextAsk++;
      const timer = window.setTimeout(() => {
        asks.delete(id);
        reject(new Error('The document did not answer.'));
      }, ANSWER_MS);
      asks.set(id, ({ value, error }) => {
        window.clearTimeout(timer);
        if (error === undefined) resolve(value as T);
        else reject(new Error(error));
      });
      post({ ...message, id });
    });
  }

  function answered({ id, value, error }: Record<string, unknown>) {
    const settle = asks.get(id as number);
    asks.delete(id as number);
    settle?.({ value, error: error as string | undefined });
  }

  const toBridge = (type: string, more: Record<string, unknown> = {}) => ({ odrViewer: true, type, ...more });

  function hearRenderer(message: string) {
    let said: PageEvent | { type: 'answer'; detail: Record<string, unknown> } | null;
    try {
      said = JSON.parse(message);
    } catch {
      return;
    }
    if (!said) return;
    if (said.type === 'answer') answered(said.detail);
    else on.told(said);
  }

  function hearBridge(m: Record<string, unknown>) {
    switch (m.type) {
      case 'background':
        // The canvas the renderer painted, for the frame to wear on the
        // overscroll. On the element, so the document stays as it was written.
        if (typeof m.color === 'string' && m.color && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(m.color)) current!.style.background = m.color;
        break;
      case 'answer':
        answered(m);
        break;
      case 'taken':
        // Not left to who asked: the question can be over by now.
        on.taken(m.value as string);
        answered(m);
        break;
      case 'focus':
        on.focus();
        break;
      case 'press':
        on.press();
        break;
      case 'escape':
        on.escape();
        break;
      case 'find':
        on.find();
        break;
      case 'next':
        on.next(m.step === -1 ? -1 : 1);
        break;
      case 'table':
        on.table(m.inside === true);
        break;
      case 'link':
        if (typeof m.href === 'string') on.link(m.href);
        break;
      case 'entry':
        if (typeof m.path === 'string' && m.path) {
          on.entry(m.path, m.save === true, typeof m.name === 'string' ? m.name : '');
        }
        break;
    }
  }

  window.addEventListener('message', ({ source, data }) => {
    if (!current || source !== current.contentWindow) return;
    if (typeof data === 'string') hearRenderer(data);
    else if (data?.odrViewer === true) hearBridge(data);
  }, { signal });

  /** Whether the page that is shown now still is, for a step that waits. */
  function watch() {
    const frame = current;
    return () => frame === current;
  }

  let turn: Promise<void> = Promise.resolve();

  const page: Page = {
    call: (name, ...args) => post({ call: name, args }),
    ask: (name, ...args) => question({ call: name, args }),
    focus: () => current?.focus(),
  };

  return {
    ...page,

    /** Shows the markup in a new frame. The box is visible already. */
    mount(html: string) {
      const frame = document.createElement('iframe');
      frame.title = 'Rendered document';
      // `allow-scripts` without `allow-same-origin`: the scripts of the renderer
      // run, and the document gets an opaque origin. See the website viewer.
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.className = 'h-full w-full border-0';
      box.replaceChildren(frame);
      current = frame;
      frame.srcdoc = withBridge(html);
    },
    /** Takes the page away. What it still owes fails. */
    clear() {
      for (const settle of asks.values()) settle({ error: 'The document was closed.' });
      asks.clear();
      box.replaceChildren();
      current = null;
    },
    isMounted: () => current !== null,
    hasFocus: () => current !== null && document.activeElement === current,
    watch,
    /** An edit that first asks the page where it is. One at a time, so that a
        second press asks after the first one moved. */
    inTurn(step: () => Promise<void>) {
      const stays = watch();
      turn = turn.then(() => (stays() ? step() : undefined)).catch((e) => console.warn(e));
    },
    /** Stops the input of the page, and gives what lets it go on. */
    hold() {
      const frame = current;
      if (!frame) return () => {};
      const focused = document.activeElement === frame;
      frame.inert = true;
      return () => {
        frame.inert = false;
        if (focused) frame.focus();
      };
    },

    /** Has the page hand its changes over, as `taken`, and start a new log. */
    takeChanges: (): Promise<unknown> => question(toBridge('take')),
    /** Closes the cell that is typed in, which makes it a change. */
    closeCell: () => post(toBridge('closeCell')),
    /** Whether a stroke or a composition is under way. */
    isBusy: (): Promise<boolean> => question(toBridge('busy')),
    hasCaret: (): Promise<boolean> => question(toBridge('hasCaret')),
    /** Puts the focus on an entry in the list of an archive. */
    focusEntry: (path: string) => post(toBridge('focusEntry', { path })),
  };
}
