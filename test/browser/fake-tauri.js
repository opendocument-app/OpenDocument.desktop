/*
  Stands in for the Rust side in a browser: a disk in memory, dialogs that the
  test answers, and events that it sends. It runs in the page before the app.
*/
export function fakeTauri(files) {
  const callbacks = {};
  const listeners = [];
  let next = 1;

  const fake = (window.fake = {
    /** By path: the bytes, and the time of the last change. */
    disk: {},
    /** What a dialog for a place answers; null is a cancel. */
    place: null,
    /** The text of the button that a question gets. */
    answer: 'Cancel',
    questions: 0,
    writes: [],
    /** The markup of each print. */
    prints: [],
    /** The links that went to the browser of the system. */
    links: [],
    title: '',
    emit(event, payload) {
      for (const l of listeners) if (l.event === event) callbacks[l.handler]({ event, payload, id: 0 });
    },
  });
  for (const [path, base64] of Object.entries(files)) {
    fake.disk[path] = { bytes: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), modified: 1 };
  }

  const commands = {
    'plugin:event|listen': (args) => listeners.push(args),
    'plugin:window|set_title': ({ value }) => void (fake.title = value),
    'plugin:dialog|save': () => fake.place,
    'plugin:dialog|message': () => {
      fake.questions++;
      return fake.answer;
    },
    take_arrivals: () => Object.keys(files).map((path) => ({ type: 'file', path })),
    find_open: () => ({ at: 'nowhere' }),
    where_open: () => ({ here: null, elsewhere: false }),
    list_checkpoints: () => [],
    hold_checkpoint: () => true,
    read_file: ({ path }) => fake.disk[path].bytes.slice().buffer,
    start_print: ({ html }) => void fake.prints.push(html),
    'plugin:opener|open_url': ({ url }) => void fake.links.push(url),
    file_stamp: ({ path }) => {
      const file = fake.disk[path];
      return file ? { size: file.bytes.length, modified: file.modified } : null;
    },
    write_file: (bytes, { headers }) => {
      const path = decodeURIComponent(headers['x-path']);
      fake.disk[path] = { bytes: new Uint8Array(bytes), modified: Date.now() };
      fake.writes.push(path);
    },
  };

  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback(callback) {
      callbacks[next] = callback;
      return next++;
    },
    unregisterCallback() {},
    invoke: async (command, args, options) => commands[command]?.(args, options) ?? null,
  };
}
