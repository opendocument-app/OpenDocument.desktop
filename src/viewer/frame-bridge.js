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
  is in a table, the page of a pdf its buttons act on, and the colour of the
  canvas.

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

  /*
    The page of a pdf that the page buttons act on. `odr.getPage` names the
    first one that reaches into the view, be it by a sliver. Here it is the one
    pressed or edited last while it is in view, until the reader scrolls on,
    and else the one that fills most of the view. Of several shown in full, it
    is the last at the end of the document, the first at its start, and the one
    in the middle between.
  */
  /** @type {Element | null} */
  var picked = null;
  function pages() {
    return Array.prototype.slice.call(document.getElementsByClassName('odr-page'));
  }
  /** @param {Element} page */
  function heightInView(page) {
    var box = page.getBoundingClientRect();
    return Math.max(0, Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0));
  }
  function targetPage() {
    var all = pages();
    if (picked && all.indexOf(picked) >= 0 && heightInView(picked) > 0) return all.indexOf(picked);
    var heights = all.map(heightInView);
    var most = Math.max.apply(null, heights);
    var atEnd = window.scrollY + window.innerHeight >= root.scrollHeight - 2;
    var middle = window.scrollY <= 2 ? 0 : atEnd ? window.innerHeight : window.innerHeight / 2;
    var found = 0;
    var nearest = Infinity;
    all.forEach(function (/** @type {Element} */ page, /** @type {number} */ i) {
      if (heights[i] < most - 1) return;
      var box = page.getBoundingClientRect();
      var away = Math.abs((box.top + box.bottom) / 2 - middle);
      if (away >= nearest) return;
      nearest = away;
      found = i;
    });
    return found;
  }
  if (odr.annotation) {
    document.addEventListener('pointerdown', function (event) {
      var target = /** @type {Element | null} */ (event.target);
      picked = target && target.closest ? target.closest('.odr-page') : null;
    }, true);
    ['wheel', 'touchmove', 'keydown'].forEach(function (type) {
      document.addEventListener(type, function () { picked = null; }, { capture: true, passive: true });
    });
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var m = event.data;
    if (!m || m.odrViewer !== true) return;
    if (m.type === 'focusEntry') focusEntry(String(m.path || ''));
    else if (m.type === 'pickPage') picked = pages()[m.page] || null;
    else if (m.type === 'targetPage') post({ type: 'answer', id: m.id, value: targetPage() });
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
    what is typed between them would be in neither log.
  */
  /** @param {number} id */
  function take(id) {
    try {
      var log = odr.editing.getOperations();
      odr.editing.committed();
      post({ type: 'taken', id: id, value: log });
    } catch (error) {
      post({ type: 'answer', id: id, error: String(error) });
    }
  }

  // A press in the document closes what the window has open over it, such as the palette.
  document.addEventListener('pointerdown', function () { post({ type: 'press' }); }, true);

  /*
    Escape leaves whatever mode the pen turned on, unless something in the
    frame - a sheet's cell editor, say - took the key for itself first.
  */
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !event.defaultPrevented) post({ type: 'escape' });
  });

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
