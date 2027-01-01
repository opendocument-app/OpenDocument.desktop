import { expect, test } from 'vitest';

import { heightFor, isTurned, typeOf } from '../../src/viewer/picture';

const u16 = (n: number, little = false) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
const u32 = (n: number, little = false) => (little ? [...u16(n & 0xffff, true), ...u16(n >>> 16, true)] : [...u16(n >>> 16), ...u16(n & 0xffff)]);
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

const segment = (marker: number, content: number[]) => [0xff, marker, ...u16(content.length + 2), ...content];

/** An EXIF segment with the width of the picture and its orientation. */
function exif(orientation: number, little: boolean) {
  const entry = (tag: number, value: number) => [...u16(tag, little), ...u16(3, little), ...u32(1, little), ...u16(value, little), 0, 0];
  return segment(0xe1, [
    ...text('Exif\0\0'),
    ...text(little ? 'II' : 'MM'),
    ...u16(42, little),
    ...u32(8, little),
    ...u16(2, little),
    ...entry(0x0100, 640),
    ...entry(0x0112, orientation),
    ...u32(0, little),
  ]);
}

const JFIF = segment(0xe0, [...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const PICTURE = [0xff, 0xda, 0, 2, 1, 2, 3];
const jpeg = (...segments: number[][]) => new File([new Uint8Array([0xff, 0xd8, ...segments.flat(), ...PICTURE])], 'a.jpg');

test.each([
  ['little', true],
  ['big', false],
])('reads the note of a camera that writes %s end first', async (_name, little) => {
  expect(await isTurned(jpeg(exif(6, little)))).toBe(true);
  expect(await isTurned(jpeg(JFIF, exif(8, little)))).toBe(true);
  expect(await isTurned(jpeg(exif(1, little)))).toBe(false);
});

test('a picture without a note lies as it is', async () => {
  expect(await isTurned(jpeg())).toBe(false);
  expect(await isTurned(jpeg(JFIF))).toBe(false);
  expect(await isTurned(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])], 'a.png'))).toBe(false);
});

test('a file that is cut short is no error', async () => {
  const whole = new Uint8Array(await jpeg(exif(6, true)).arrayBuffer());
  for (let length = 0; length < 40; length++) {
    expect(await isTurned(new File([whole.slice(0, length)], 'cut.jpg'))).toBe(false);
  }
});

test('the bytes say the type, not the name', async () => {
  expect(await typeOf(new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'a.png', { type: 'image/png' }))).toBe('image/jpeg');
  expect(await typeOf(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])], 'a.jpg'))).toBe('image/png');
  expect(await typeOf(new File(['GIF89a..'], 'a'))).toBe('image/gif');
  expect(await typeOf(new File(['RIFF....WEBP'], 'a.png', { type: 'image/png' }))).toBeNull();
});

test('only a tall picture gets a height', () => {
  expect(heightFor(1080, 2400)).toBe('16cm');
  expect(heightFor(200, 300)).toBeUndefined();
  expect(heightFor(4000, 3000)).toBeUndefined();
});
