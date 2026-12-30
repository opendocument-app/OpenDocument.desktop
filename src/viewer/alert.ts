/* The alert under the bar of a document: one message at a time. */
import { controlsOf } from './controls';

type Tone = 'error' | 'warn';
type Choice = [label: string, run: () => void];

/** Shows a message, or none for null. The answer takes it back, unless another
    one took its place. */
export type Say = (message: string | null, tone?: Tone, choices?: Choice[]) => () => void;

const TONES: Record<Tone, string[]> = {
  error: ['bg-red-50', 'text-red-700', 'dark:bg-red-950/40', 'dark:text-red-300'],
  warn: ['bg-amber-50', 'text-amber-800', 'dark:bg-amber-950/40', 'dark:text-amber-200'],
};

/** How long a warning without a choice stays. */
const WARNING = 6000;

export function choiceButton([label, run]: Choice) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mr-3 font-semibold underline underline-offset-2 hover:no-underline';
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

/** `failed` hears of each error. */
export function createAlert(root: HTMLElement, failed: (message: string) => void) {
  const note = controlsOf(root).find('alert');
  let timer: number | undefined;
  /** Grows with each message, to tell whether one is still the last. */
  let last = 0;

  /* One with a choice in it stays until the choice is made. */
  const say: Say = (message, tone = 'error', choices = []) => {
    const mine = ++last;
    const takeBack = () => {
      if (mine === last) say(null);
    };
    window.clearTimeout(timer);
    note.textContent = message ?? '';
    if (choices.length) note.append(' ', ...choices.map(choiceButton));
    note.hidden = !message;
    note.classList.remove(...TONES.error, ...TONES.warn);
    if (!message) return takeBack;
    note.classList.add(...TONES[tone]);
    if (tone === 'warn' && !choices.length) timer = window.setTimeout(takeBack, WARNING);
    if (tone === 'error') failed(message);
    return takeBack;
  };

  return {
    say,
    /** It waits for a choice. */
    asks: () => note.querySelector('button') !== null,
  };
}
