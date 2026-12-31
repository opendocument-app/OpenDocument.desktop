/*
  The slide show. It is the page's: it fits a slide to the frame and steps it.
  Here the frame gets the whole window, and the whole screen where the web view
  gives it. The button that ends it is in the same box, as a full screen shows
  nothing else.
*/
import { controlsOf } from './controls';
import type { DocumentFrame } from './document-frame';

const WHOLE_WINDOW = ['!fixed', '!inset-0', '!h-auto', '!w-auto', 'z-50'];

/** `signal` ends what it hears outside of the root. */
export function createSlideShow(
  root: HTMLElement,
  signal: AbortSignal,
  frame: DocumentFrame,
  isEditing: () => boolean,
) {
  const { find } = controlsOf(root);
  const box = find('slide-show');
  const startBtn = find<HTMLButtonElement>('present');
  const stopBtn = find<HTMLButtonElement>('present-stop');

  let running = false;

  function start() {
    // From the slide the edits act on, which need not be the top one in view.
    const stays = frame.watch();
    const from = isEditing() ? frame.ask('editing.currentSlide').catch(() => null) : Promise.resolve(null);
    void from.then((slide) => {
      if (!stays()) return;
      if (typeof slide === 'number') frame.call('presentation.start', slide);
      else frame.call('presentation.start');
    });
    void box.requestFullscreen?.().catch(() => {});
    frame.focus();
  }

  const stop = () => frame.call('presentation.stop');

  /** Whether the page runs it. */
  function show(on: boolean) {
    running = on;
    for (const c of WHOLE_WINDOW) box.classList.toggle(c, on);
    stopBtn.hidden = !on;
    if (!on && document.fullscreenElement === box) void document.exitFullscreen().catch(() => {});
  }

  startBtn.addEventListener('click', start);
  stopBtn.addEventListener('click', stop);
  // Escape leaves the full screen, and the page does not see the key.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && running) stop();
  }, { signal });

  return {
    show,
    /** Ends it at once: its document goes out of sight. */
    leave() {
      if (!running) return;
      stop();
      show(false);
    },
  };
}
