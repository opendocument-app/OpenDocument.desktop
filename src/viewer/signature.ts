/*
  The signature: strokes drawn once on a pad, as `odr.annotation.setStamp`
  takes them. It stays in this window, and on this computer only where the
  reader ticks the box. Without the tick it is used in this document only, and
  a kept one goes. A drawing replaces the one before: there is one signature,
  not a list.
*/
import { preference } from '../preferences';
import { controlsOf } from './controls';

/** Each stroke as x and y in turn. */
export type Strokes = number[][];

/** Thinner than a drawing, and the blue of a ballpoint, so it looks signed on a
    printout and not printed. The apps use the same ink. */
export const SIGNATURE_INK = { color: '#0d3773', width: 1.5 };

/** How long a press on the signature tool takes to draw a new one instead. */
const LONG_PRESS_MS = 500;

const kept = preference<Strokes | null>(
  'odr-signature',
  null,
  (value) =>
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((s) => Array.isArray(s) && s.length >= 2 && s.length % 2 === 0 && s.every(Number.isFinite)),
);

/** `drawn` hears of each new signature. */
export function createSignature(root: HTMLElement, drawn: () => void) {
  const { find, all } = controlsOf(root);
  const dialog = find<HTMLDialogElement>('sign');
  const pad = find<HTMLCanvasElement>('sign-pad');
  const keep = find<HTMLInputElement>('sign-keep');
  const doneBtn = find<HTMLButtonElement>('sign-done');

  let signature = kept.get();
  /** What is on the pad. */
  let strokes: Strokes = [];

  function paint() {
    const ratio = window.devicePixelRatio || 1;
    pad.width = pad.clientWidth * ratio;
    pad.height = pad.clientHeight * ratio;
    const pen = pad.getContext('2d')!;
    pen.scale(ratio, ratio);
    pen.strokeStyle = SIGNATURE_INK.color;
    pen.lineWidth = 2.5;
    pen.lineCap = pen.lineJoin = 'round';
    for (const stroke of strokes) {
      pen.beginPath();
      pen.moveTo(stroke[0], stroke[1]);
      for (let i = 2; i < stroke.length; i += 2) pen.lineTo(stroke[i], stroke[i + 1]);
      // a dot has no line to draw
      if (stroke.length === 2) pen.lineTo(stroke[0], stroke[1] + 0.01);
      pen.stroke();
    }
    doneBtn.disabled = strokes.length === 0;
  }

  function open() {
    strokes = signature ? signature.map((s) => [...s]) : [];
    keep.checked = kept.get() !== null;
    dialog.showModal();
    paint();
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  find('sign-open').addEventListener('click', open);
  find('sign-clear').addEventListener('click', () => {
    strokes = [];
    paint();
  });
  find('sign-cancel').addEventListener('click', close);
  doneBtn.addEventListener('click', () => {
    signature = strokes;
    kept.set(keep.checked ? signature : null);
    close();
    drawn();
  });

  let drawing = false;
  pad.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    drawing = true;
    pad.setPointerCapture(e.pointerId);
    strokes.push([e.offsetX, e.offsetY]);
    paint();
  });
  pad.addEventListener('pointermove', (e) => {
    if (!drawing || !e.isPrimary) return;
    strokes.at(-1)?.push(e.offsetX, e.offsetY);
    paint();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    pad.addEventListener(type, () => {
      drawing = false;
    });
  }

  for (const tool of all('tool')) if (tool.dataset.viewerTool === 'stamp') openOnLongPress(tool);

  /*
    A long press on the tool draws a new signature, as the arrow does. The
    click that ends the press is then not a press of the tool. A right click
    goes the same way.
  */
  function openOnLongPress(tool: HTMLElement) {
    let timer = 0;
    // a pointer is down on the tool, and the click it ends with is its own
    let down = false;
    // that click comes after the pad opened, and is not a press of the tool
    let pressed = false;
    const drawNew = () => {
      window.clearTimeout(timer);
      pressed = down;
      open();
    };
    tool.addEventListener('pointerdown', (e) => {
      pressed = false;
      if (e.button !== 0) return;
      down = true;
      timer = window.setTimeout(drawNew, LONG_PRESS_MS);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel'] as const) {
      tool.addEventListener(type, () => {
        window.clearTimeout(timer);
        // the click comes after pointerup, and still belongs to the press
        if (type !== 'pointerup') down = false;
      });
    }
    // by then the press is over, whether a click ended it or not
    dialog.addEventListener('close', () => {
      pressed = false;
      down = false;
    });
    tool.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!dialog.open) drawNew();
    });
    tool.addEventListener(
      'click',
      (e) => {
        down = false;
        if (!pressed) return;
        pressed = false;
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
  }

  return {
    /** The signature, or null before one is drawn. Another document may have
        kept one since. */
    strokes: () => (signature ??= kept.get()),
    open,
    close,
  };
}
