/*
  The edit strip: the tools under the bar in the edit mode. It shows those that
  the document offers, and what the page reports of the selection. Each group
  of tools is a module of its own, and they know nothing of each other.
*/
import { createColourTools } from './colour-tools';
import { controlsOf } from './controls';
import type { DocumentFrame } from './document-frame';
import { NO_OFFERS, type EditOffers } from './edit-offers';
import { createFormatTools } from './format-tools';
import { createInsertTools } from './insert-tools';
import { createMarkTools } from './mark-tools';
import type { AnnotationTool, DrawingTool, SelectionStyle } from './page';
import { createStripLayout } from './strip-layout';
import { createStructureTools } from './structure-tools';

/** The width of a line that a Draw tool makes, in points. */
const INK_WIDTH = 2;

export interface EditStripHost {
  frame: DocumentFrame;
  /** The focus goes to the page, unless another document is in use. */
  focusPage(): void;
  say(message: string): void;
}

export function createEditStrip(root: HTMLElement, signal: AbortSignal, { frame, focusPage, say }: EditStripHost) {
  const strip = controlsOf(root).find('strip');
  let offers = NO_OFFERS;

  const layout = createStripLayout(root);
  const styles = createFormatTools(root, frame);
  const structure = createStructureTools(root, frame);

  const colours = createColourTools(root, signal, {
    apply(tool, hex) {
      if (tool.startsWith('mark:')) marks.recolour(tool.slice(5) as AnnotationTool);
      // The pen takes the colour at once, and a colour picked for it arms it.
      else if (tool === 'pen') inserts.armPen();
      else frame.call('editing.format', { [tool]: hex });
    },
    documentColours: async () => (offers.calls.length ? frame.ask('editing.documentColors') : null),
  });

  const inserts = createInsertTools(root, {
    frame,
    focusPage,
    pen: () => ({ color: colours.colourOf('pen'), width: `${INK_WIDTH}pt` }),
    say,
  });

  const marks = createMarkTools(root, {
    page: frame,
    colourOf: (tool) => colours.colourOf(`mark:${tool}`),
    width: INK_WIDTH,
  });

  function layOut() {
    layout.paint(inserts.armedButton() ?? marks.armedButton());
  }

  function offer(next: EditOffers) {
    offers = next;
    for (const tools of [styles, structure, inserts, marks]) tools.offer(offers);
    colours.setSheet(offers.isSheet);
  }

  function showSelection(style: SelectionStyle) {
    styles.showSelection(style);
    colours.showSelection(style);
    if (structure.showSelection(style)) layOut();
  }

  return {
    /** Another page is there, and this is what it takes. */
    offer,
    /** Shows it in the edit mode, and lays it out again. */
    paint(editing: boolean) {
      strip.hidden = !editing;
      if (!editing) {
        colours.close();
        inserts.putAway();
      }
      layOut();
    },
    /** The document goes. */
    reset() {
      offer(NO_OFFERS);
      showSelection({});
      marks.showArmed(null);
      marks.closeSignature();
      layout.reset();
    },

    showSelection,
    /** The page armed another tool for marks, or none. */
    showArmed(tool: AnnotationTool | null) {
      marks.showArmed(tool);
      layOut();
    },
    /** The page armed the pen or the eraser, or none. */
    showDrawing(tool: DrawingTool | null) {
      inserts.showArmed(tool);
      layOut();
    },
    disarmMarks: marks.disarm,
    slideLayout: structure.slideLayout,

    /** Closes the palette and the signature pad. */
    closePopups() {
      colours.close();
      marks.closeSignature();
    },
    /** Closes the palette or else the comment. False where neither is open. */
    closeTopmost() {
      const open = [colours, inserts.comment].find((part) => part.isOpen());
      open?.close();
      return open !== undefined;
    },
  };
}
