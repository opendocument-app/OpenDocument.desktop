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
  the window takes, the links and the entries of an archive, whether the caret
  is in a table, and the colour of the canvas.

  Plain javascript rather than typescript because it is inlined verbatim: the
  viewer imports it as a string and writes it into the markup before mounting.
  Nothing here may spell a closing script tag, which would end the inline
  block early.
*/
(function () {
  'use strict';

  /** @type {any} */
  var odr = /** @type {any} */ (window).odr || {};
  var root = document.documentElement;

  /* The list of an archive's entries. */
  var ENTRIES = '.odr-files';

  /** @param {Record<string, unknown>} message */
  function post(message) {
    message.odrViewer = true;
    // `*`: the frame has no origin to name, and nothing here is a secret.
    window.parent.postMessage(message, '*');
  }

  /*
    A `srcdoc` document resolves urls against the page that holds it, so a
    pdf's `#p2` points at the page's own url, and a click would navigate the
    frame onto the homepage. This script scrolls a fragment in the frame. The
    renderer removes the `href` of a relative link, and it gives an external
    link `target="_blank"`, which the sandbox keeps inert because it has no
    `allow-popups`.
  */
  var anchors = document.querySelectorAll('a[href^="#"]');
  for (var i = 0; i < anchors.length; ++i) {
    var a = /** @type {HTMLAnchorElement} */ (anchors[i]);
    if (a.closest(ENTRIES)) continue;
    var href = a.getAttribute('href') || '';
    a.removeAttribute('href');
    a.style.cursor = 'pointer';
    a.addEventListener('click', onFragment(href.slice(1)));
  }

  /*
    The sandbox has no `allow-popups`, so an external link does nothing by
    itself. The app opens it in the browser of the system. The app checks the
    scheme again.

    An archive lists each entry as a link to its path in the archive, and the
    entry's ↓ link carries `download`. That path is no url, so the app reads
    the entry out of the archive instead. An entry the listing carries inline
    has a `data:` url there, and `download` names it.
  */
  document.addEventListener('click', function (event) {
    var target = /** @type {Element | null} */ (event.target);
    var link = target && target.closest ? target.closest('a[href]') : null;
    if (!link) return;
    var url = link.getAttribute('href') || '';
    if (link.closest(ENTRIES)) {
      event.preventDefault();
      post({ type: 'entry', path: url, save: link.hasAttribute('download'), name: link.getAttribute('download') || '' });
      return;
    }
    if (!/^(https?|mailto):/i.test(url)) return;
    event.preventDefault();
    post({ type: 'link', href: url });
  });

  /** @param {string} id */
  function onFragment(id) {
    return function (/** @type {Event} */ event) {
      event.preventDefault();
      var target = document.getElementById(id);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  /* The focus goes to the entry the viewer came back from. */
  /** @param {string} path */
  function focusEntry(path) {
    var links = document.querySelectorAll('.odr-files a[href]:not([download])');
    for (var i = 0; i < links.length; i++) {
      var link = /** @type {HTMLElement} */ (links[i]);
      if (link.getAttribute('href') !== path) continue;
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' });
      return;
    }
  }

  /* A checkpoint waits for the end of a stroke and of a composition. */
  var composing = false;
  var pressed = false;
  document.addEventListener('compositionstart', function () { composing = true; }, true);
  document.addEventListener('compositionend', function () { composing = false; }, true);
  document.addEventListener('pointerdown', function () { pressed = true; }, true);
  document.addEventListener('pointermove', function (event) { if (!event.buttons) pressed = false; }, { capture: true, passive: true });
  ['pointerup', 'pointercancel', 'dragend'].forEach(function (type) {
    window.addEventListener(type, function () { pressed = false; }, true);
  });

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var m = event.data;
    if (!m || m.odrViewer !== true) return;
    if (m.type === 'focusEntry') focusEntry(String(m.path || ''));
    else if (m.type === 'busy') post({ type: 'answer', id: m.id, value: composing || pressed });
    else if (m.type === 'hasCaret') post({ type: 'answer', id: m.id, value: hasCaret() });
    else if (m.type === 'take') take(m.id);
    else if (m.type === 'closeCell') closeCell();
  });

  function hasCaret() {
    var selection = window.getSelection();
    return selection !== null && selection.rangeCount > 0;
  }

  /* The renderer takes what a cell's editor holds when it loses the focus. */
  function closeCell() {
    var editor = /** @type {HTMLElement | null} */ (document.querySelector('.odr-sheet-editor'));
    if (editor) editor.blur();
  }

  /*
    Hands the changes over and starts a new log, in one go: with two calls,
    what is typed between them would be in neither log. A cell that is still
    open closes first, because the log does not have it before.
  */
  /** @param {number} id */
  function take(id) {
    try {
      closeCell();
      var log = odr.editing.getOperations();
      odr.editing.committed();
      post({ type: 'taken', id: id, value: log });
    } catch (error) {
      post({ type: 'answer', id: id, error: String(error) });
    }
  }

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

  /*
    The usual zoom, of the document and not of the web view: Ctrl with the
    wheel, which is also what a trackpad's pinch sends, zooms here, around the
    pointer. WebKit on a Mac pinches with gesture events. The keys are the
    menu's. The page reports each zoom to the viewer itself.
  */
  if (typeof odr.adjustZoom === 'function') {
    window.addEventListener(
      'wheel',
      function (event) {
        if (!event.ctrlKey) return;
        event.preventDefault();
        // A line of a mouse wheel is about 40 pixels of a trackpad. A notch,
        // some 100 pixels, is about the step of the buttons; a pinch sends
        // many small deltas.
        var delta = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
        odr.adjustZoom(Math.exp(-Math.max(-60, Math.min(60, delta)) / 250), event);
      },
      { passive: false },
    );
    var gestureScale = 1;
    var touch = navigator.maxTouchPoints > 0;
    document.addEventListener('gesturestart', function (event) {
      if (touch) return;
      event.preventDefault();
      gestureScale = 1;
    });
    document.addEventListener('gesturechange', function (event) {
      if (touch) return;
      event.preventDefault();
      var scale = /** @type {any} */ (event).scale;
      if (!(scale > 0)) return;
      odr.adjustZoom(scale / gestureScale, event);
      gestureScale = scale;
    });
  }

  /* The row and column buttons of a text act on the table the caret is in, so
     the viewer is told when it goes into one and out. */
  var inTable = false;
  function reportTable() {
    var selection = window.getSelection();
    var node = selection && selection.anchorNode;
    var element = node && (node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement);
    var now = !!(element && element.closest('td'));
    if (now === inTable) return;
    inTable = now;
    post({ type: 'table', inside: now });
  }
  if (odr.editing && odr.editing.supports('insertTable')) {
    document.addEventListener('selectionchange', reportTable);
  }

  // The canvas the renderer painted on the body, for the frame to wear on the
  // overscroll; see the viewer.
  post({ type: 'background', color: getComputedStyle(document.body).backgroundColor });
})();
