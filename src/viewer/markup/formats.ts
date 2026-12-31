/*
  The types of documents: what can be made new, and the colour of each.
*/
import { extensionOf } from '../../file-names';

/*
  The new documents of the start screen, by type, as on the web app
  (`src/components/viewer/AppHome.astro`). Each type has the formats the
  engine can make for it, the OpenDocument format first. The page of a type
  makes the first format; the chips under it choose.
*/
export type Kind = 'text' | 'sheet' | 'slide' | 'draw';
export const BLANKS: { kind: Kind; label: string; formats: { ext: string; app: string }[] }[] = [
  {
    kind: 'text',
    label: 'Text document',
    formats: [
      { ext: 'odt', app: 'OpenDocument' },
      { ext: 'docx', app: 'Word' },
    ],
  },
  {
    kind: 'sheet',
    label: 'Spreadsheet',
    formats: [
      { ext: 'ods', app: 'OpenDocument' },
      { ext: 'xlsx', app: 'Excel' },
    ],
  },
  {
    kind: 'slide',
    label: 'Presentation',
    formats: [
      { ext: 'odp', app: 'OpenDocument' },
      { ext: 'pptx', app: 'PowerPoint' },
    ],
  },
  {
    kind: 'draw',
    label: 'Drawing',
    formats: [{ ext: 'odg', app: 'OpenDocument' }],
  },
];

/* A drawing has no colour of its own in the brand, so it is grey. */
export const band: Record<Kind, string> = {
  text: 'bg-brand-text',
  sheet: 'bg-brand-sheet',
  slide: 'bg-brand-slide',
  draw: 'bg-on-surface-variant',
};
export const ink: Record<Kind, string> = {
  text: 'text-brand-text',
  sheet: 'text-brand-sheet',
  slide: 'text-brand-slide',
  draw: 'text-on-surface-variant',
};

/* The colour of a file by its kind, as the tiles show it. */
export function toneOf(name: string) {
  const ext = extensionOf(name);
  if (/^(ods|ots|fods|xlsx|xlsm|xltx|xltm|xls|xlt|csv|numbers)$/.test(ext)) return ink.sheet;
  if (/^(odp|otp|fodp|pptx|pptm|potx|potm|ppsx|ppsm|ppt|pot|pps|key)$/.test(ext)) return ink.slide;
  if (ext === 'pdf') return 'text-brand-pdf';
  if (/^(odg|otg|fodg|txt|md|markdown)$/.test(ext)) return ink.draw;
  return ink.text;
}
