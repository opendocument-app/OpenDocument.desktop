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
  /** The questions whose answer is the changes of the page. */
  const takes = new Set<number>();

  /* `*` because the frame has no origin to name. */
  function post(message: Record<string, unknown>) {
    current?.contentWindow?.postMessage(message, '*');
  }

  /* A page that never answers fails the question, rather than hanging the
     button that waits on it. */
  function question<T>(message: Record<string, unknown>, id = nextAsk++): Promise<T> {
    return new Promise((resolve, reject) => {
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
    // Not left to who asked: the question can be over by now, and the page does
    // not have the changes any more.
    if (takes.delete(id as number) && error === undefined) on.taken(value as string);
    const settle = asks.get(id as number);
    asks.delete(id as number);
    settle?.({ value, error: error as string | undefined });
  }

  /** Closes the cell that is typed in, which makes it a change or says why not. */
  const closeCell = () => post({ odrViewer: true, type: 'closeCell' });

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
      takes.clear();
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

    closeCell,
    /** Has the page hand its changes over, as `taken`, and start a new log. */
    takeChanges(): Promise<unknown> {
      const id = nextAsk++;
      takes.add(id);
      closeCell();
      return question({ call: 'editing.takeOperations' }, id);
    },
  };
}
