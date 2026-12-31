/*
  The pages of a pdf, the slides of a presentation or the sheets of a workbook
  in the overview: what it lists, their pictures, and the changes to them.
  `overview.ts` draws the list and hears the presses.

  The parts show as they are with the edits so far. Their pictures come from a
  second decode of the file, so the frame of the document has nothing to do
  with them.
*/
import type { OpenDocument, OpenOptions, View } from '../core/backend';
import { controlsOf, keepFocus } from './controls';
import { createOverview, PICTURE_WIDTH, type Change, type Part } from './overview';
import type { Answer, Page } from './page';
import { viewsOf } from './views';

export type PartKind = 'page' | 'slide' | 'sheet';
type PdfPage = Answer<'annotation.getPages'>[number];

/** The time the typing pauses before the pictures are made again. */
const QUIET_MS = 400;

const WORDS = {
  page: {
    title: 'Pages',
    options: 'Page options',
    one: (number: string) => `Page ${number}`,
    acts: { turn: 'Turn', new: 'Blank page', up: 'Move page up', down: 'Move page down', delete: 'Delete' },
  },
  slide: {
    title: 'Slides',
    options: 'Slide options',
    one: (number: string) => `Slide ${number}`,
    acts: { turn: null, new: 'New slide', up: 'Move slide up', down: 'Move slide down', delete: 'Delete slide' },
  },
  sheet: {
    title: 'Sheets',
    options: 'Sheet options',
    one: (number: string) => number,
    acts: { turn: null, new: 'New sheet', up: 'Move sheet left', down: 'Move sheet right', delete: 'Delete sheet' },
  },
} as const;

/** How a part is rendered for its picture. */
const PICTURE_OPTIONS: OpenOptions = {
  editable: false,
  lazyLayout: false,
  fragment: true,
  pageBorders: false,
  viewportWidth: PICTURE_WIDTH,
};

/** The document as the overview sees it. */
export interface PartsDocument {
  /** What it has; null for a document without parts. */
  partKind: PartKind | null;
  editing: boolean;
  /** Its parts can be added, moved and deleted now. */
  changeable: boolean;
  /** Its pages could be, in edit mode. */
  arrangeable: boolean;
  /** The page takes marks, and knows of pages that were moved. */
  markable: boolean;
  sheetNames: string[];
  /** The part the page shows, from 0. */
  current: number;
}

export interface PartsHost {
  document(): PartsDocument;
  page: Page;
  /** Decodes the file once more, with the changes so far where `edited`. Null
      where no document is open. */
  decode(options: OpenOptions, edited: boolean): Promise<OpenDocument | null>;
  /** The part counts as shown before the page confirms it. */
  setCurrent(index: number): void;
  /** The layout a new slide starts from. */
  slideLayout(): number;
  /** Runs one step after the other, while the document stays. */
  inTurn(step: () => Promise<void>): void;
  say(message: string): void;
}

/** The second decode, and its view of each part. */
interface Pictures {
  doc: OpenDocument;
  views: View[];
}

/* A page alone, in the size of a picture. Its frame runs no script. */
const pictureMarkup = (html: string) =>
  `<!doctype html><style>html,body{margin:0;overflow:hidden}</style>${html.replace(/<script[\s\S]*?<\/script>/g, '')}`;

export function createParts(root: HTMLElement, signal: AbortSignal, host: PartsHost) {
  const { page } = host;
  const { find, all } = controlsOf(root);
  const openBtns = all<HTMLButtonElement>('overview-open');
  const strip = find('overview-strip');
  const line = find('overview-line');
  const title = find('overview-title');
  const history = find('overview-history');
  const actBtns = all<HTMLButtonElement>('part');

  let pictures: Pictures | null = null;
  /** What the parts shown have their pictures from. */
  let painted: Pictures | null = null;
  /** Grows with each paint, so that one that is overtaken stops. */
  let paints = 0;
  /** The part picked in an overview that covers the document. */
  let picked: number | null = null;
  let timer: number | undefined;

  const overview = createOverview(root, signal, {
    label(i) {
      const { partKind } = host.document();
      return partKind ? WORDS[partKind].one(String(i + 1)) : '';
    },
    async picture(i) {
      const view = pictures?.views[i];
      return view ? pictureMarkup((await pictures!.doc.render(view.index)).html) : '';
    },
    go(i) {
      // Over the document, a part is picked first where it can be changed.
      const { changeable, current } = host.document();
      const picks = changeable && i !== (picked ?? current);
      picked = overview.covers() ? i : null;
      page.call('setPage', i);
      overview.setCurrent(i, false);
      if (overview.covers() && !picks) {
        overview.close(false);
        page.focus();
      }
    },
    change: (what, i) => host.inTurn(() => change(what, i)),
    move: (from, to) => host.inTurn(async () => move(from, to)),
    opened(on) {
      picked = null;
      for (const b of openBtns) b.setAttribute('aria-expanded', String(on));
      if (on) return void refresh();
      // Also the decode that is still under way.
      paints++;
      dropPictures();
    },
  });

  keepFocus(...openBtns);
  for (const b of openBtns) {
    b.addEventListener('click', () => {
      if (overview.isOpen()) overview.close();
      else if (host.document().partKind) overview.open(b);
    });
  }

  function dropPictures() {
    void pictures?.doc.close().catch(() => {});
    pictures = null;
  }

  async function takePictures(edited: boolean) {
    const mine = paints;
    const doc = await host.decode(PICTURE_OPTIONS, edited);
    if (!doc) return;
    try {
      const { parts: views } = await viewsOf(doc);
      if (mine !== paints) return void doc.close().catch(() => {});
      dropPictures();
      pictures = { doc, views };
    } catch (e) {
      void doc.close().catch(() => {});
      throw e;
    }
  }

  /** Lists the parts again, where the overview is open. */
  async function refresh() {
    window.clearTimeout(timer);
    const { partKind } = host.document();
    if (!partKind || !overview.isOpen()) return;
    const mine = ++paints;
    const words = WORDS[partKind];
    title.textContent = words.title;
    for (const b of actBtns) {
      const label = words.acts[b.dataset.viewerPart as Change];
      b.hidden = label === null;
      if (label) b.querySelector('span')!.textContent = label;
    }
    if (partKind !== 'sheet') {
      try {
        // The page turns and moves its pages itself, so their pictures stay.
        if (partKind === 'slide') await takePictures(true);
        else if (!pictures) await takePictures(false);
      } catch (e) {
        // Without pictures, the numbers still lead there.
        console.warn(e);
      }
    }
    const parts = await LISTS[partKind]();
    if (mine !== paints || partKind !== host.document().partKind) return;
    overview.setOptions(words.options);
    overview.update(parts, pictures !== painted);
    painted = pictures;
    // A delete or an undo can take the last ones away.
    if (picked !== null) picked = Math.max(0, Math.min(picked, parts.length - 1));
    overview.setCurrent(picked ?? Math.min(host.document().current, parts.length - 1));
  }

  const LISTS: Record<PartKind, () => Promise<Part[]>> = { page: listPages, slide: listSlides, sheet: listSheets };

  /* A part without a size gets a usual one. */
  function sizeOf(index: number, usualHeight: number) {
    const size = pictures?.views[index]?.pageSize;
    return { width: size?.width || 3, height: size?.height || usualHeight };
  }

  async function listSheets(): Promise<Part[]> {
    const { sheetNames } = host.document();
    return sheetNames.map((name, i) => ({ key: `${i}`, name, picture: null, width: 1, height: 1, turn: 0, own: true }));
  }

  async function listSlides(): Promise<Part[]> {
    const count = pictures?.views.length || (await page.ask('getPageCount').catch(() => 0));
    return Array.from({ length: count }, (_, i) => ({ key: `${i}`, picture: i, ...sizeOf(i, 2), turn: 0, own: true }));
  }

  async function listPages(): Promise<Part[]> {
    const pages: PdfPage[] = host.document().markable
      ? await page.ask('annotation.getPages').catch(() => [])
      : (pictures?.views ?? []).map((_, i) => ({ page: i, rotate: 0 }));
    let blanks = 0;
    let size = sizeOf(0, 4);
    return pages.map((shown) => {
      const index = 'page' in shown ? shown.page : undefined;
      // A blank page has the size of the one before it.
      if (index !== undefined) size = sizeOf(index, 4);
      return {
        key: index === undefined ? `blank${blanks++}` : `${index}`,
        picture: index ?? null,
        ...size,
        turn: shown.rotate,
        own: index !== undefined,
      };
    });
  }

  /* One part, one undo. */
  async function change(what: Change, at: number) {
    switch (what) {
      case 'up':
        return move(at, at - 1);
      case 'down':
        return move(at, at + 1);
      case 'turn':
        page.call('annotation.rotatePage', at);
        return follow(at);
      case 'new':
        insert(at + 1);
        return follow(at + 1);
      case 'delete':
        await remove(at);
        if (picked !== null) picked = at;
        void refresh();
    }
  }

  function insert(at: number) {
    const { partKind } = host.document();
    if (partKind === 'page') page.call('annotation.insertPage', at);
    else if (partKind === 'slide') page.call('editing.insertSlide', { layout: host.slideLayout(), index: at });
    else page.call('editing.insertSheet', { index: at });
  }

  async function remove(at: number) {
    const { partKind } = host.document();
    if (partKind === 'slide') page.call('editing.removeSlide', { page: at });
    else if (partKind === 'sheet') page.call('editing.removeSheet', { sheet: at });
    else if (await page.ask('annotation.removePage', at)) {
      // Which one went is not always plain to see.
      host.say(`Page ${String(at + 1)} was deleted. Undo brings it back.`);
    }
  }

  function move(from: number, to: number) {
    const { partKind } = host.document();
    if (partKind === 'page') page.call('annotation.movePage', from, to);
    else if (partKind === 'slide') page.call('editing.moveSlide', { page: from, index: to });
    else page.call('editing.moveSheet', { sheet: from, index: to });
    follow(to);
  }

  function follow(to: number) {
    page.call('setPage', to);
    host.setCurrent(to);
    if (picked !== null) picked = to;
    void refresh();
  }

  return {
    refresh,
    /** As `refresh`, once the typing pauses. */
    refreshSoon() {
      if (!overview.isOpen()) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refresh(), QUIET_MS);
    },
    /** The buttons that open it, and what it offers. */
    paint() {
      const { partKind, editing, changeable, arrangeable, sheetNames } = host.document();
      const inStrip = editing && (partKind === 'slide' || (partKind === 'page' && arrangeable));
      strip.hidden = !inStrip;
      line.style.display = inStrip ? '' : 'none';
      for (const b of openBtns) {
        if (!strip.contains(b)) {
          b.hidden = partKind === null || inStrip || (partKind === 'sheet' && sheetNames.length < 2);
          // A wide window has the tabs of a workbook.
          b.classList.toggle('sm:hidden', partKind === 'sheet');
        }
        if (partKind) b.title = b.ariaLabel = WORDS[partKind].title;
      }
      history.hidden = !changeable;
      overview.setChangeable(changeable);
    },
    /** The page shows another part. */
    showCurrent: () => overview.setCurrent(picked ?? host.document().current),
    hideMenu: overview.hideMenu,
    close() {
      window.clearTimeout(timer);
      overview.close(false);
    },
    stop: overview.stop,
  };
}
