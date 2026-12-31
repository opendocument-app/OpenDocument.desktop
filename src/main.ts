import './styles.css';

import { WasmBackend } from './core/wasm-backend';
import * as platform from './platform';
import { startShell } from './viewer/shell';
import { startTitleBar } from './viewer/title-bar';
import { mountViewer } from './viewer/viewer';

const root = document.getElementById('app');
if (!root) throw new Error('no #app');

startTitleBar(root);
// An engine for each document, so that a file that breaks one takes no other along.
const shell = startShell({
  stage: root,
  home: (pane, elsewhere) => mountViewer({ root: pane, backend: new WasmBackend(), keeper: new WasmBackend(), elsewhere }),
  mount: (root, pane) => mountViewer({ root, backend: new WasmBackend(), keeper: new WasmBackend(), pane }),
});

const smoke = await platform.smokePath();
if (smoke) {
  const { runSmoke } = await import('./smoke');
  await runSmoke(shell, smoke);
} else {
  await platform.onOpenPaths((paths) => void shell.openPaths(paths));
}
