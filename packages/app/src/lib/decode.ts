/** Decodes any supported input (JPG, PNG, WebP, TIFF, HEIC) to an ImageBitmap. Heavy decoders load on demand. */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  const name = (file as File).name ?? '';
  const type = file.type;
  try {
    if (/\.(heic|heif)$/i.test(name) || /hei[cf]/i.test(type)) {
      const { default: heic2any } = await import('heic2any');
      const out = await heic2any({ blob: file, toType: 'image/png' });
      return await createImageBitmap(Array.isArray(out) ? out[0]! : out);
    }
    if (/\.tiff?$/i.test(name) || type === 'image/tiff') {
      const mod = await import('utif2');
      const UTIF = (mod as unknown as { default?: typeof import('utif2') }).default ?? mod;
      const buf = await file.arrayBuffer();
      const page = UTIF.decode(buf)[0];
      if (!page) throw new Error('empty tiff');
      UTIF.decodeImage(buf, page);
      const rgba = UTIF.toRGBA8(page);
      return await createImageBitmap(new ImageData(new Uint8ClampedArray(rgba), page.width, page.height));
    }
    return await createImageBitmap(file);
  } catch {
    throw new Error(`${name || 'This image'} could not be decoded. Use JPG, PNG, WebP, TIFF or HEIC.`);
  }
}
