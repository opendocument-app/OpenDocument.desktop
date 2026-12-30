/*
  The strip a comment is typed into. A comment carries a name, so the name is
  asked here and kept on this computer.
*/
import { textPreference } from '../preferences';
import { controlsOf } from './controls';

const keptAuthor = textPreference('odr-comment-author');

export interface CommentHost {
  /** Puts the comment at the caret. False where the page refused it. */
  insert(comment: { text: string; author: string }): Promise<boolean>;
  focusPage(): void;
}

export function createCommentForm(root: HTMLElement, host: CommentHost) {
  const { find } = controlsOf(root);
  const form = find<HTMLFormElement>('comment');
  const text = find<HTMLInputElement>('comment-text');
  const author = find<HTMLInputElement>('comment-author');

  function open() {
    form.hidden = false;
    author.value ||= keptAuthor.get();
    text.value = '';
    text.focus();
  }

  function close() {
    form.hidden = true;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // a comment holds no tab
    const comment = { text: text.value.trim().replace(/\t/g, ' '), author: author.value.trim() };
    if (!comment.text) return;
    keptAuthor.set(comment.author);
    // Where the page refused, the alert says why and the text stays.
    if (!(await host.insert(comment))) return;
    close();
    host.focusPage();
  });
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    close();
    host.focusPage();
  });
  find('comment-close').addEventListener('click', close);

  return { open, close, isOpen: () => !form.hidden };
}
