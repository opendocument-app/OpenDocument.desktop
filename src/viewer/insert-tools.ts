/*
  What goes into a document at the caret - a picture, a table, a comment - and
  the pen and the eraser that draw on it.
*/
import { createCommentForm } from './comment-form';
import { controlsOf, keepFocus } from './controls';
import type { DocumentFrame } from './document-frame';
import { NO_OFFERS, type EditOffers } from './edit-offers';
import type { DrawingTool, EditGesture } from './page';
import { pictureOf } from './picture';

type Insert = 'picture' | 'table' | 'comment';

/* The call of `odr.editing` that each one needs. A text takes all three, a
   slide only the picture. */
const INSERTS: Record<Insert, EditGesture> = {
  picture: 'insertImage',
  table: 'insertTable',
  comment: 'insertComment',
};

export interface InsertHost {
  frame: DocumentFrame;
  /** The focus goes to the page, unless another document is in use. */
  focusPage(): void;
  pen(): { color: string; width: string };
  /** Another tool is armed now. */
  armed(): void;
  say(message: string): void;
}

export function createInsertTools(root: HTMLElement, host: InsertHost) {
  const { frame, say } = host;
  const { find, all } = controlsOf(root);
  const insertGroup = find('inserts');
  const insertBtns = all<HTMLButtonElement>('insert');
  const imageInput = find<HTMLInputElement>('image');
  const drawGroup = find('drawing');
  const drawBtns = all<HTMLButtonElement>('draw');

  let offers = NO_OFFERS;
  /** The pen or the eraser, armed until it is pressed again. */
  let armedTool: DrawingTool | null = null;

  const comment = createCommentForm(root, {
    async insert(content) {
      const stays = frame.watch();
      const done = await frame.ask('editing.insertComment', content).catch(() => false);
      return done && stays();
    },
    focusPage: frame.focus,
  });

  function show(tool: DrawingTool | null) {
    armedTool = tool;
    for (const b of drawBtns) b.setAttribute('aria-pressed', String(b.dataset.viewerDraw === armedTool));
  }

  /* The page does not say which tool is armed, so it is asked after each press. */
  async function arm(tool: DrawingTool | null) {
    if (tool === 'pen') frame.call('editing.setPen', host.pen());
    frame.call('editing.setTool', tool);
    show(await frame.ask('editing.getTool').catch(() => null));
    host.armed();
  }

  /* Runs `insert` if the text has a caret to put something at. If not, the pen
     goes down, as it takes the caret away, and a message asks for one. A slide
     and a drawing take a picture without a caret. */
  async function atTheCaret(what: Insert, insert: () => void) {
    const free = offers.calls.includes('insertSlide') || (offers.isDrawing && what === 'picture');
    if (!free && !(await frame.hasCaret())) {
      if (armedTool) await arm(null);
      say('Put the cursor in the text first.');
      return;
    }
    insert();
  }

  async function insertPicture(file: File) {
    const stays = frame.watch();
    try {
      const image = await pictureOf(file);
      if (!stays()) return;
      frame.call('editing.insertImage', image);
      host.focusPage();
    } catch (e) {
      say(
        e instanceof RangeError
          ? `${file.name} is larger than 10 MB, so it cannot go into the document.`
          : `${file.name} is not a picture the app can read.`,
      );
    }
  }

  const insert: Record<Insert, () => void> = {
    picture: () => imageInput.click(),
    table: () => frame.call('editing.insertTable', { rows: 3, columns: 3 }),
    comment: comment.open,
  };

  keepFocus(...insertBtns, ...drawBtns);
  for (const b of insertBtns) {
    const what = b.dataset.viewerInsert as Insert;
    b.addEventListener('click', () => {
      if (what === 'comment' && comment.isOpen()) comment.close();
      else frame.inTurn(() => atTheCaret(what, insert[what]));
    });
  }
  imageInput.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    imageInput.value = '';
    if (file) void insertPicture(file);
  });
  for (const b of drawBtns) {
    const tool = b.dataset.viewerDraw as DrawingTool;
    b.addEventListener('click', () => frame.inTurn(() => arm(armedTool === tool ? null : tool)));
  }

  return {
    offer(next: EditOffers) {
      offers = next;
      const { calls, isSheet } = offers;
      for (const b of insertBtns) b.hidden = !calls.includes(INSERTS[b.dataset.viewerInsert as Insert]);
      insertGroup.hidden = insertBtns.every((b) => b.hidden);
      drawGroup.hidden = !calls.includes('setTool');
      drawGroup.dataset.viewerIn = isSheet ? 'draw' : 'insert';
    },
    /** The edit mode ends, and the page puts the pen away with it. */
    putAway() {
      show(null);
      comment.close();
    },
    armPen: () => frame.inTurn(() => arm('pen')),
    armedButton: () => drawBtns.find((b) => b.dataset.viewerDraw === armedTool),
    comment: { isOpen: comment.isOpen, close: comment.close },
  };
}
