/*
  What was thrown, in words. The engine and the browser throw errors with a
  name; Tauri throws plain texts.
*/

/** The name of an error, such as `WrongPassword`. */
export const errorName = (e: unknown) => (e instanceof Error ? e.name : undefined);

/** What it says, for the user to read. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message || e.name : String(e ?? '')) || 'Unknown error.';
