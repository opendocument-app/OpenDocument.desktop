/* Stroke icons, from the website (`src/components/Icon.astro`). */
export const ICONS = {
  lock: 'M5 11V8a7 7 0 0 1 14 0v3M5 11h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35',
  /* The search glass with a minus or a plus: the zoom of the page, apart
     from the size of its text. */
  zoomOut: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35M8 11h6',
  zoomIn: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35M8 11h6M11 8v6',
  pencil: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2ZM17 21v-8H7v8M7 3v5h8',
  printer: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6v-8Z',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  close: 'M18 6 6 18M6 6l12 12',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chevron: 'm6 9 6 6 6-6',
  undo: 'M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13',
  redo: 'M21 7v6h-6M3 17a9 9 0 0 1 15-6.7L21 13',
  highlighter: 'm9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4l8 8Z',
  underline: 'M7 3v6a5 5 0 0 0 10 0V3M4 20h16',
  strike: 'M16 4H9a3 3 0 0 0-2.83 4M14 12a4 4 0 0 1 0 8H6M4 12h16',
  squiggle: 'M7 3v6a5 5 0 0 0 10 0V3M3 20c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0',
  scribble: 'M3 17c2-4 4.5-9 6.5-8.5S8 16 10.5 16.5 15 10 17 10.5 15 17 21 15',
  alignLeft: 'M21 6H3M15 12H3M17 18H3',
  alignCenter: 'M21 6H3M17 12H7M19 18H5',
  alignRight: 'M21 6H3M21 12H9M21 18H7',
  alignJustify: 'M3 6h18M3 12h18M3 18h18',
  fill: 'm19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11ZM5 2l5 5M2 13h15M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z',
  rowAbove: 'M3 14h18v6H3zM12 3v7M8.5 6.5h7',
  rowBelow: 'M3 4h18v6H3zM12 14v7M8.5 17.5h7',
  rowDelete: 'M3 8h18v8H3zM10 10l4 4M14 10l-4 4',
  columnLeft: 'M14 3h6v18h-6zM3 12h7M6.5 8.5v7',
  columnRight: 'M4 3h6v18H4zM14 12h7M17.5 8.5v7',
  columnDelete: 'M8 3h8v18H8zM10 10l4 4M14 10l-4 4',
  slideAdd: 'M3 5h14v10H3zM20 15v6M17 18h6',
  slideDelete: 'M3 5h18v12H3zM9 8l6 6M15 8l-6 6',
  eraser: 'M20 20H9l-5.4-5.4a2 2 0 0 1 0-2.8l8.2-8.2a2 2 0 0 1 2.8 0l5.8 5.8a2 2 0 0 1 0 2.8L13 19.6M8 8l8 8',
  lines: 'M6 4v4a4 4 0 0 0 8 0V4M4 14h14M3 20c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0',
  sheetDelete: 'M3 4h18v12H3zM3 8h18M9 4v12M10 10.5l4 4M14 10.5l-4 4',
  textBox: 'M3 5h18v14H3zM8 9h8M12 9v7',
  tableAdd: 'M3 4h18v7M3 4v16h9M3 10h18M9 4v16M18 14v7M14.5 17.5h7',
  tableDelete: 'M3 4h18v8M3 4v16h9M3 10h18M9 4v16M15 15l6 6M21 15l-6 6',
  // The two lists, a level in and out, and a numbering that starts again.
  listBullet: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  listNumber: 'M10 6h11M10 12h11M10 18h11M4 4l1.5-1v6M3.5 15.5a1.5 1.5 0 1 1 2.6 1L3.5 20H6.5',
  indent: 'M21 5H3M21 12h-9M21 19H3M3 9l4 3-4 3',
  outdent: 'M21 5H3M21 12h-9M21 19H3M7 9l-4 3 4 3',
  listRestart: 'M3 4l1.5-1v6M9 6h12M3 14h14a4 4 0 0 1 0 8h-6M14 19l-3 3 3 3',
  image: 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 5M15.5 9h.01',
  comment: 'M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z',
  present: 'M3 4h18v12H3zM12 16v4M8 20h8M10 7.5v5l4-2.5-4-2.5Z',
  /* Sign here: the cross, the line, and the pen on it. Not a scribble, which
     is Draw's. */
  signature: 'M3 21h18M4 11l4 4M8 11l-4 4M12 17l1-3 6.5-6.5a1.4 1.4 0 0 1 2 2L15 16l-3 1Z',
  // The pages of a pdf: the group, one turned, one added, one taken out.
  // The overview: pages in rows.
  pages: 'M4 4h6v7H4zM14 4h6v7h-6zM4 14h6v7H4zM14 14h6v7h-6z',
  pageRotate: 'M4 10h10v11H4zM10 4h5a5 5 0 0 1 5 5v3M17 9.5l3 3 3-3',
  pageAdd: 'M13 21H5V3h8l4 4v4M13 3v4h4M18 15v6M15 18h6',
  pageDelete: 'M13 21H5V3h8l4 4v4M13 3v4h4M16 16l5 5M21 16l-5 5',
  // A table, and a slide on its stand: the group buttons of a narrow strip.
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16',
  slide: 'M3 4h18v12H3zM12 16v4M8 20h8',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
  plus: 'M12 5v14M5 12h14',
  split: 'M4 5h16v14H4zM12 5v14',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM14 3v5h5',
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, className = 'h-4 w-4') {
  return `<svg viewBox="0 0 24 24" class="${className}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;
}

/* The launcher icon as a vector, from the website (`src/components/Logo.astro`). */
export function logo(className = 'h-9 w-9') {
  return `<svg viewBox="0 0 48 48" class="${className}" aria-hidden="true" fill="none">
  <rect x="5" y="14" width="24" height="29" rx="2.5" fill="var(--brand-slide)" />
  <rect x="10" y="10" width="25" height="30" rx="2.5" fill="var(--brand-sheet)" />
  <path d="M17.5 5h13.1L40 14.2v20.3A2.5 2.5 0 0 1 37.5 37h-20A2.5 2.5 0 0 1 15 34.5v-27A2.5 2.5 0 0 1 17.5 5Z" fill="var(--brand-text)" />
  <path d="M27.5 5h3.1L40 14.2v20.3A2.5 2.5 0 0 1 37.5 37h-10V5Z" fill="#42a0d0" />
  <path d="M30.6 5 40 14.2h-7a2.4 2.4 0 0 1-2.4-2.4V5Z" fill="#a9bac7" />
  <g fill="#fff"><rect x="19.5" y="24.5" width="16" height="2.1" rx="1.05" /><rect x="19.5" y="29" width="16" height="2.1" rx="1.05" /></g>
  <text x="27.5" y="21" text-anchor="middle" fill="#fff" font-family="system-ui, sans-serif" font-size="9.5" font-weight="700" letter-spacing="-0.3">ODR</text>
</svg>`;
}
