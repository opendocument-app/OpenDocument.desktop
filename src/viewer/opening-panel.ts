/* What stands in the place of a document while it opens: what goes on, or the
   question for its password. */
import { controlsOf } from './controls';

export interface OpeningPanelHost {
  /** The document is in front, so the question may take the focus. */
  isInFront(): boolean;
  /** The user gives no password. */
  cancel(): void;
}

export function createOpeningPanel(root: HTMLElement, { isInFront, cancel }: OpeningPanelHost) {
  const { find } = controlsOf(root);
  const spinner = find('spinner');
  const lock = find('lock');
  const status = find('status');
  const hint = find('hint');
  const form = find<HTMLFormElement>('password');
  const input = find<HTMLInputElement>('password-input');
  let answer: ((password: string) => void) | null = null;

  function paint(message: string, isError: boolean, asks: boolean) {
    status.textContent = message;
    status.classList.toggle('text-red-600', isError);
    status.classList.toggle('dark:text-red-400', isError);
    spinner.hidden = asks;
    lock.hidden = hint.hidden = form.hidden = !asks;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { value } = input;
    input.value = '';
    answer?.(value);
    answer = null;
  });
  find('password-cancel').addEventListener('click', cancel);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel();
  });

  return {
    busy: (message: string) => paint(message, false, false),
    /** Fails with the reason of `signal` once that is aborted. */
    askPassword(name: string, wrong: boolean, signal: AbortSignal): Promise<string> {
      paint(wrong ? 'That password is not correct' : `${name} is password-protected`, wrong, true);
      hint.textContent = wrong
        ? `Type the password of ${name} again.`
        : 'Type its password. The document is decrypted on this computer.';
      input.value = '';
      if (isInFront()) input.focus();
      return new Promise((resolve, reject) => {
        answer = resolve;
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    },
  };
}
