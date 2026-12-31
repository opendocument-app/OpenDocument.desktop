import { defineConfig } from 'vitest/config';

// Not the config of the app: a unit test needs no styles and no fixed port. The
// browser test starts the app with its own config.
export default defineConfig({
  define: { __ODR_VERSION__: JSON.stringify('test') },
  test: { include: ['test/unit/*.test.ts', 'test/browser/*.test.mjs'] },
});
