import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  compressToWebp,
  isSupportedImageMime,
  MAX_WEBP_WIDTH,
} from '../services/imageProcessor.js';

test('compressToWebp resizes oversized images to <= 1024px width and encodes as WebP', async () => {
  // Generate a 1600x900 PNG buffer
  const widePng = await sharp({
    create: {
      width: 1600,
      height: 900,
      channels: 4,
      background: { r: 158, g: 59, b: 36, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const { buffer, info } = await compressToWebp(widePng);

  assert.equal(info.format, 'webp');
  assert.equal(info.width, MAX_WEBP_WIDTH);
  assert.equal(info.height, 576);
  assert.ok(buffer.length > 0);
  // Check WebP RIFF magic bytes
  assert.equal(buffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buffer.subarray(8, 12).toString('ascii'), 'WEBP');
});

test('compressToWebp does not upscale smaller images', async () => {
  const smallPng = await sharp({
    create: {
      width: 400,
      height: 500,
      channels: 3,
      background: { r: 37, g: 92, b: 75 },
    },
  })
    .png()
    .toBuffer();

  const { info } = await compressToWebp(smallPng);
  assert.equal(info.format, 'webp');
  assert.equal(info.width, 400);
  assert.equal(info.height, 500);
});

test('isSupportedImageMime validates PNG, JPEG, and WebP only', () => {
  assert.equal(isSupportedImageMime('image/png'), true);
  assert.equal(isSupportedImageMime('image/jpeg'), true);
  assert.equal(isSupportedImageMime('image/webp'), true);
  assert.equal(isSupportedImageMime('image/svg+xml'), false);
  assert.equal(isSupportedImageMime('application/pdf'), false);
});
