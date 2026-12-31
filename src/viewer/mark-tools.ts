/*
  The marks of a pdf: the marker, the lines, the pen, the eraser and the
  signature.

  A tool button does one of three things, and only the page can tell which,
  because only the page can see the selection. The annotator's `press` decides:
  with text selected, the tool marks that selection once, and then no tool stays
  armed. Without a selection, a press arms the tool, and a second press disarms
  it. An armed tool marks every selection as it is made.
*/
import { controlsOf, keepFocus } from './controls';
import type { EditOffers } from './edit-offers';
import type { AnnotationTool, Page } from './page';
import { createSignature, SIGNATURE_INK } from './signature';

export interface MarkHost {
  page: Page;
  /** The colour picked for a tool, as `#rrggbb`. */
  colourOf(tool: string): string;
  /** The width of a line. */
  width: number;
}

/* `#rrggbb` to the 0..1 rgb triple that the annotator takes. */
function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function createMarkTools(root: HTMLElement, { page, colourOf, width }: MarkHost) {
  const { find, all } = controlsOf(root);
  const groups = all('mark');
  const toolBtns = all<HTMLButtonElement>('tool');
  const signToast = find('sign-toast');
  const signature = createSignature(root, armSignature);

  /** The tool that the page has armed, as it reports it. */
  let armed: AnnotationTool | null = null;

  const styleOf = (tool: AnnotationTool) => ({ color: rgbOf(colourOf(tool)), width });

  function press(tool: AnnotationTool) {
    if (tool !== 'stamp') page.call('annotation.press', tool, styleOf(tool));
    else if (armed === 'stamp') disarm();
    else if (signature.strokes()) armSignature();
    else signature.open();
  }

  /* A signature goes where the next tap is and never onto a selection, so it is
     armed without `press`. */
  function armSignature() {
    const strokes = signature.strokes();
    page.call('annotation.setStamp', strokes && { strokes });
    page.call('annotation.setColor', rgbOf(SIGNATURE_INK.color));
    page.call('annotation.setWidth', SIGNATURE_INK.width);
    page.call('annotation.setTool', 'stamp');
  }

  function disarm() {
    page.call('annotation.setTool', null);
  }

  keepFocus(...toolBtns);
  for (const b of toolBtns) b.addEventListener('click', () => press(b.dataset.viewerTool as AnnotationTool));

  return {
    offer({ marks }: EditOffers) {
      for (const el of groups) el.hidden = !marks;
    },
    /** As the highlight colour of a document does: it marks a selection once, and
        it recolours the tool if the tool is armed. Otherwise only the input
        keeps the colour. */
    recolour: (tool: AnnotationTool) => page.call('annotation.recolor', tool, styleOf(tool)),
    disarm,
    showArmed(tool: AnnotationTool | null) {
      armed = tool;
      for (const b of toolBtns) b.setAttribute('aria-pressed', String(b.dataset.viewerTool === armed));
      signToast.hidden = armed !== 'stamp';
    },
    armedButton: () => toolBtns.find((b) => b.dataset.viewerTool === armed),
    closeSignature: signature.close,
  };
}
