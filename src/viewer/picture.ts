/*
  A picture that goes into a document, as `odr.editing.insertImage` takes it.
*/

import type { InsertImageRequest } from './page';

type PictureType = InsertImageRequest['type'];

const PICTURE_BYTES = 10 * 1024 * 1024;
/** The longest side of a picture drawn anew, in pixels. */
const REDRAWN_SIDE = 4096;
/** The height an upright picture gets at most, in centimetres. The page fits a
    picture in a text to its width alone, so a tall one would pass its end. */
const UPRIGHT_HEIGHT = 16;

/** The type that the bytes state, whatever the file is called. Null for one that
    the engine does not take: it goes in as a PNG. */
export async function typeOf(file: Blob): Promise<PictureType | null> {
  const start = String.fromCharCode(...new Uint8Array(await file.slice(0, 8).arrayBuffer()));
  if (start === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (start.startsWith('\xff\xd8')) return 'image/jpeg';
  return /^GIF8[79]a/.test(start) ? 'image/gif' : null;
}

/** The height to ask for, for a picture of these pixels at 96 to an inch.
    Undefined where the page finds the size. */
export function heightFor(width: number, height: number) {
  return height > width && (height / 96) * 2.54 > UPRIGHT_HEIGHT ? `${UPRIGHT_HEIGHT}cm` : undefined;
}

/** Whether a JPEG lies on its side with an EXIF note to turn it. The browser
    follows the note, but office suites do not. */
export async function isTurned(file: File) {
  const view = new DataView(await file.slice(0, 128 * 1024).arrayBuffer());
  try {
    if (view.getUint16(0) !== 0xffd8) return false;
    // the segments ahead of the picture; EXIF is an APP1
    for (let at = 2; view.getUint8(at) === 0xff && view.getUint8(at + 1) !== 0xda; ) {
      if (view.getUint8(at + 1) === 0xe1 && view.getUint32(at + 4) === 0x45786966) {
        const tiff = at + 10;
        const little = view.getUint16(tiff) === 0x4949;
        const tags = tiff + view.getUint32(tiff + 4, little);
        for (let i = 0; i < view.getUint16(tags, little); i++) {
          const tag = tags + 2 + i * 12;
          if (view.getUint16(tag, little) === 0x0112) return view.getUint16(tag + 8, little) > 1;
        }
      }
      at += 2 + view.getUint16(at + 2);
    }
  } catch {
    // cut short or damaged: whether it is a picture is for the browser to say
  }
  return false;
}

/* A picked picture as `odr.editing.insertImage` takes it: a PNG, JPEG or GIF of
   at most 10 MiB, in base64. */
export async function pictureOf(file: File): Promise<InsertImageRequest> {
  const turned = await isTurned(file);
  let type = await typeOf(file);
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  let blob: Blob = file;
  // a gif would lose its animation, so a large one is refused
  const large = file.size > PICTURE_BYTES && type !== 'image/gif';
  if (turned || large || !type) {
    const canvas = document.createElement('canvas');
    // Safari draws nothing on a canvas much larger than this
    const scale = Math.min(1, REDRAWN_SIDE / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encoded = (type: string) =>
      new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), type, 0.9),
      );
    blob = await encoded(turned || type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
    if (blob.size > PICTURE_BYTES && blob.type === 'image/png') {
      // a jpeg has no transparency, so what is clear becomes white
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      blob = await encoded('image/jpeg');
    }
    type = blob.type as PictureType;
  }
  bitmap.close();
  if (blob.size > PICTURE_BYTES) throw new RangeError('too large');
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { data: url.slice(url.indexOf(',') + 1), type, height: heightFor(width, height) };
}
