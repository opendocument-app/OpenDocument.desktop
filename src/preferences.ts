/*
  What the app keeps on this computer between two starts, each under a key of
  its own. Every window of the app reads and writes the same.
*/

export interface Preference<T> {
  /** What was kept, or the fallback. */
  get(): T;
  /** Keeps it. The fallback is not kept, but forgotten. */
  set(value: T): void;
}

interface Format<T> {
  /** Undefined for a text that is not valid. */
  parse(text: string): T | undefined;
  write(value: T): string;
}

/** A preference kept as JSON. `valid` says whether what was read is one: it can
    be anything, so `valid` checks more than its type says. */
export function preference<T>(key: string, fallback: T, valid: (value: T) => boolean): Preference<T> {
  return keep(key, fallback, {
    parse(text) {
      const value = JSON.parse(text);
      return valid(value) ? value : undefined;
    },
    write: JSON.stringify,
  });
}

/** A preference that is a text, kept as it is. */
export function textPreference(key: string): Preference<string> {
  return keep(key, '', { parse: (text) => text, write: (text) => text });
}

function keep<T>(key: string, fallback: T, format: Format<T>): Preference<T> {
  return {
    get() {
      try {
        const text = localStorage.getItem(key);
        return (text === null ? undefined : format.parse(text)) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(value) {
      try {
        if (value === fallback) localStorage.removeItem(key);
        else localStorage.setItem(key, format.write(value));
      } catch {
        // Storage that keeps nothing gives the fallback the next time.
      }
    },
  };
}

/** Whether documents follow the dark mode of the system. */
export const darkenDocuments = preference('setting.darken', true, (value) => typeof value === 'boolean');
