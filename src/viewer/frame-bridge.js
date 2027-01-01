// @ts-check
/*
  Taken from the website (`src/scripts/frame-bridge.js`). Keep the two in
  step: a fix in one is usually a fix in the other.

  Runs inside the rendered document, appended by the viewer after the
  renderer's own scripts. The frame is sandboxed with `allow-scripts` and
  without `allow-same-origin`, so it has an opaque origin: the page cannot
  reach into it, and nothing in it - a `javascript:` link in a dropped document
  included - can reach the page. What crosses is `postMessage`.

  The renderer speaks for itself there. The viewer renders with `hostOrigin`,
  so it calls `odr.*` and hears every `odr.on*` callback without this script.
  Only what the renderer does not tell a host is here: the presses and keys
  the window takes, and the colour of the canvas.

  Plain javascript rather than typescript because it is inlined verbatim: the
  viewer imports it as a string and writes it into the markup before mounting.
  Nothing here may spell a closing script tag, which would end the inline
  block early.
*/
(function () {
  'use strict';

  /** @type {any} */
  var odr = /** @type {any} */ (window).odr || {};

  /** @param {Record<string, unknown>} message */
  function post(message) {
    message.odrViewer = true;
    // `*`: the frame has no origin to name, and nothing here is a secret.
    window.parent.postMessage(message, '*');
  }

  /* The sandbox has no `allow-popups`, and the path of an archive's entry is no
     url, so the app opens both. */
  if (odr.setLinksToHost) odr.setLinksToHost(true);
  if (odr.setPointerZoom) odr.setPointerZoom(true);

  /*
    The editor of a cell takes its text as it loses the focus, and only then says
    why it cannot take a formula. A log that is read from an open one leaves the
    formula out without a word.
  */
  window.addEventListener('message', function (event) {
    if (event.source !== window.parent || !event.data || event.data.odrViewer !== true) return;
    var active = /** @type {HTMLElement | null} */ (document.activeElement);
    if (event.data.type === 'closeCell' && active && active.tagName === 'TEXTAREA') active.blur();
  });

  // A press in the document closes what the window has open over it, such as the palette.
  document.addEventListener('pointerdown', function () { post({ type: 'press' }); }, true);
  window.addEventListener('focus', function () { post({ type: 'focus' }); });

  /*
    Escape leaves whatever mode the pen turned on, unless something in the
    frame - a sheet's cell editor, say - took the key for itself first.
  */
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !event.defaultPrevented) post({ type: 'escape' });
  });

  /* Ctrl+Tab goes to the next document of the window. */
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab' || !event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    post({ type: 'next', step: event.shiftKey ? -1 : 1 });
  }, true);

  /*
    Ctrl+F and Cmd+F open the search strip of the viewer, not the find of the
    browser. The page lays out only the parts near the viewport, so the find
    of the browser does not reach the rest, but `odr.search` does.
  */
  document.addEventListener('keydown', function (event) {
    if (typeof odr.search !== 'function') return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      post({ type: 'find' });
    }
  });

  // The canvas the renderer painted on the body, for the frame to wear on the
  // overscroll; see the viewer.
  post({ type: 'background', color: getComputedStyle(document.body).backgroundColor });
})();
