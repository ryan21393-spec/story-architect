import sharp from 'sharp';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_WEBP_WIDTH = 1024;
export const WEBP_QUALITY = 80;

/**
 * Normalizes EXIF rotation, constrains maximum width to 1024px (without upscaling),
 * and encodes the image as WebP at 80% quality.
 *
 * @param {Buffer} inputBuffer
 * @returns {Promise<{ buffer: Buffer, info: import('sharp').OutputInfo }>}
 */
export async function compressToWebp(inputBuffer) {
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length === 0) {
    throw new Error('Cannot process an empty image buffer.');
  }

  const { data, info } = await sharp(inputBuffer)
    .rotate()
    .resize({
      width: MAX_WEBP_WIDTH,
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true });

  return { buffer: data, info };
}

export function isSupportedImageMime(mimeType) {
  if (!mimeType || typeof mimeType !== 'string') return false;
  return ALLOWED_IMAGE_MIME_TYPES.has(mimeType.toLowerCase().trim());
}
