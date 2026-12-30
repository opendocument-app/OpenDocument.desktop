/*
  The bar of the pane in front is the title bar of the window. Its empty room
  drags the window, and a double click there does what the system has set. On
  Windows and Linux the buttons of the window and the menu lie over its ends;
  on macOS the system puts its own there.
*/
import * as platform from '../platform';
import { icon } from './icons';

const LABELS = { minimize: 'Minimize', maximize: 'Maximize', close: 'Close window' };
const SHAPES = {
  minimize: 'M1 5.5h9',
  maximize: 'M1.5 1.5h8v8h-8z',
  restore: 'M1.5 3.5h6v6h-6zM3.5 3.5v-2h6v6h-2',
  close: 'm1.5 1.5 8 8M9.5 1.5l-8 8',
};
const shape = (name: keyof typeof SHAPES) =>
  `<svg viewBox="0 0 11 11" class="h-[11px] w-[11px]" aria-hidden="true" fill="none" stroke="currentColor"><path d="${SHAPES[name]}"/></svg>`;

/* Not a control, a tab or a popup of the bar. */
function isEmpty(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (target.matches('[data-title-buttons]')) return true;
  const bar = target.closest('[data-pane-head]')?.firstElementChild;
  return !!bar?.contains(target) && !target.closest('button, a, input, select, [role=dialog], [role=tablist] > *');
}

export function startTitleBar(app: HTMLElement) {
  const about = platform.titleBar();
  if (!about) return;
  const mac = about.system === 'macos';
  app.dataset.system = about.system;

  let pressed: [number, number] | null = null;
  /* A drag on Linux takes the mouse away at once, so the second click of two
     would never come. There it waits for the mouse to move. */
  let held: [number, number] | null = null;
  document.addEventListener('mousedown', (e) => {
    pressed = held = null;
    if (e.button !== 0 || !isEmpty(e.target)) return;
    // The caret stays in the document.
    e.preventDefault();
    if (e.detail === 1 && about.system === 'linux') held = [e.clientX, e.clientY];
    else if (e.detail === 1) void platform.dragWindow();
    // macOS waits for the button to come up in the same place.
    else if (e.detail === 2 && mac) pressed = [e.clientX, e.clientY];
    else if (e.detail === 2) void platform.titleAction('double-click');
  });
  document.addEventListener('mousemove', (e) => {
    if (!held) return;
    const moved = Math.hypot(e.clientX - held[0], e.clientY - held[1]) > 3;
    if (moved && e.buttons === 1) void platform.dragWindow();
    if (moved || e.buttons !== 1) held = null;
  });
  document.addEventListener('mouseup', (e) => {
    if (pressed && pressed[0] === e.clientX && pressed[1] === e.clientY) void platform.titleAction('double-click');
    pressed = null;
  });
  void platform.onFocus((focused) => app.toggleAttribute('data-idle', !focused));

  if (mac) {
    // The end of full screen shows only after its animation, and that comes
    // after the last resize.
    let turn = 0;
    const paint = async () => {
      const mine = ++turn;
      for (let i = 0; i < 12 && mine === turn; ++i) {
        app.toggleAttribute('data-full', await platform.isFullscreen());
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    };
    window.addEventListener('resize', () => void paint());
    void paint();
    return;
  }

  /* A press leaves the focus where it is, so Copy in the menu is still for the
     document. */
  function button(label: string, html: string, act: (button: HTMLButtonElement) => void) {
    const el = document.createElement('button');
    el.type = 'button';
    el.title = el.ariaLabel = label;
    el.innerHTML = html;
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', () => act(el));
    return el;
  }

  let maximize: HTMLButtonElement | null = null;
  function group(side: 'left' | 'right', names: platform.TitleButton[]) {
    const el = document.createElement('div');
    el.dataset.titleButtons = side;
    for (const name of names) {
      const one = button(LABELS[name], shape(name), () =>
        name === 'close' ? void platform.closeWindow() : void platform.titleAction(name),
      );
      one.dataset.titleButton = name;
      if (name === 'maximize') maximize = one;
      el.append(one);
    }
    app.append(el);
    return el;
  }
  const left = group('left', about.left);
  const right = group('right', about.right);
  const menu = button('Menu', icon('menu'), (el) => {
    const box = el.getBoundingClientRect();
    void platform.showMenu(box.left, box.bottom);
  });
  menu.dataset.titleMenu = '';
  menu.setAttribute('aria-haspopup', 'menu');
  left.append(menu);

  async function paint() {
    app.style.setProperty('--title-left', `${left.offsetWidth}px`);
    app.style.setProperty('--title-right', `${right.offsetWidth}px`);
    if (!maximize) return;
    const box = maximize.getBoundingClientRect();
    void platform.maximizeArea(document.fullscreenElement ? null : [box.x, box.y, box.width, box.height]);
    const on = await platform.isMaximized();
    maximize.innerHTML = shape(on ? 'restore' : 'maximize');
    maximize.title = maximize.ariaLabel = on ? 'Restore' : 'Maximize';
  }
  window.addEventListener('resize', () => void paint());
  // The page keeps its size there, but the maximize area is in real pixels.
  void platform.onScale(() => void paint());
  // The styles can come after this script, and give the buttons their size.
  const sized = new ResizeObserver(() => void paint());
  sized.observe(left);
  sized.observe(right);
  document.addEventListener('fullscreenchange', () => void paint());
  void platform.onMaximizeLook((look) => maximize?.setAttribute('data-look', look));
  void paint();
}
