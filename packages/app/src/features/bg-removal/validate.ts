import { isSampleFile } from './samples';
import { MAX_FILE_MB, MAX_IMAGES } from './types';

export const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif,.heic,.heif,.tif,.tiff';

const MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/tiff', 'image/heic', 'image/heif']);
const EXT = /\.(jpe?g|png|webp|tiff?|heic|heif)$/i;
/** Formats browsers cannot decode: accepted, but shown without a preview. */
export const NO_PREVIEW = /\.(heic|heif|tiff?)$/i;

export function validateFiles(files: readonly File[], alreadyAdded: number): { accepted: File[]; notice: string } {
  const accepted: File[] = [];
  const messages = new Set<string>();
  for (const f of files) {
    if (alreadyAdded + accepted.length >= MAX_IMAGES) {
      messages.add(`Only ${MAX_IMAGES} images at a time.`);
      continue;
    }
    if (!isSampleFile(f) && !MIME.has(f.type) && !EXT.test(f.name)) {
      messages.add(`${f.name} can’t be added. Use JPG, PNG, WebP, TIFF or HEIC.`);
      continue;
    }
    if (f.size > MAX_FILE_MB * 1_048_576) {
      messages.add(`${f.name} is over ${MAX_FILE_MB} MB.`);
      continue;
    }
    accepted.push(f);
  }
  return { accepted, notice: [...messages].join(' ') };
}
