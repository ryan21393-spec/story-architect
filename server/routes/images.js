import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import {
  compressToWebp,
  isSupportedImageMime,
  MAX_UPLOAD_BYTES,
} from '../services/imageProcessor.js';
import { formatSupabaseError } from '../services/supabase.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
  fileFilter(_req, file, cb) {
    if (isSupportedImageMime(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error('Only PNG, JPG/JPEG, and WebP images are supported.');
      err.statusCode = 400;
      cb(err);
    }
  },
});

function verifyImageGenPassword(expectedPassword, providedPassword) {
  const expected = String(expectedPassword || '').trim();
  const provided = String(providedPassword || '').trim();
  if (!expected || !provided) return false;

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    crypto.timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function getConfiguredImageGenPassword(config) {
  if (config && config.imageGenPassword !== undefined) {
    return String(config.imageGenPassword || '');
  }
  return String(process.env.IMAGE_GEN_PASSWORD || '');
}

export function createImagesRouter({ supabaseService, geminiService, config = {} }) {
  const router = Router();

  // POST /api/verify-image-password — Verify unlock password without calling Gemini
  router.post('/verify-image-password', (req, res) => {
    const expected = getConfiguredImageGenPassword(config);
    const provided = req.get('x-image-gen-password') ?? req.body?.password ?? '';

    if (!verifyImageGenPassword(expected, provided)) {
      return res.status(403).json({ error: 'Image generation is locked.' });
    }

    res.json({ unlocked: true });
  });

  // POST /api/generate-image — Gemini image generation -> sharp WebP -> Supabase Storage
  router.post('/generate-image', async (req, res, next) => {
    try {
      const expectedPassword = getConfiguredImageGenPassword(config);
      const providedPassword = req.get('x-image-gen-password') ?? req.body?.password ?? '';

      if (!verifyImageGenPassword(expectedPassword, providedPassword)) {
        return res.status(403).json({ error: 'Image generation is locked.' });
      }

      const db = supabaseService.requireClient();
      const { entityId, visualPrompt } = req.body || {};

      if (!entityId) {
        return res.status(400).json({ error: 'entityId is required.' });
      }

      const { data: entity, error: fetchErr } = await db
        .from('entities')
        .select('*')
        .eq('id', entityId)
        .single();

      if (fetchErr || !entity) {
        return res.status(404).json({
          error: fetchErr
            ? formatSupabaseError(fetchErr, supabaseService.schema)
            : 'Entity not found.',
        });
      }

      if (entity.metadata_json?.imageLocked) {
        return res.status(423).json({
          error: 'This image is locked. Unlock it first before regenerating.',
        });
      }

      const promptToUse = String(visualPrompt || entity.visual_prompt || entity.name || '').trim();
      if (!promptToUse) {
        return res.status(400).json({ error: 'A visual prompt is required to generate artwork.' });
      }

      const rawImageBuffer = await geminiService.generateImage({
        prompt: promptToUse,
        entityType: entity.entity_type,
        title: entity.name,
      });

      const { buffer: webpBuffer, info } = await compressToWebp(rawImageBuffer);

      const { publicUrl } = await supabaseService.uploadWebpAsset({
        bookId: entity.book_id,
        assetKey: `${entity.entity_type}-${entity.id}`,
        webpBuffer,
      });

      const { data: updatedEntity, error: updateErr } = await db
        .from('entities')
        .update({
          image_url: publicUrl,
          visual_prompt: promptToUse,
          is_custom_image: false,
        })
        .eq('id', entity.id)
        .select('*')
        .single();

      if (updateErr) {
        return res.status(500).json({
          error: formatSupabaseError(updateErr, supabaseService.schema),
        });
      }

      res.json({
        entity: updatedEntity,
        image: {
          url: publicUrl,
          format: 'webp',
          width: info.width,
          height: info.height,
          bytes: webpBuffer.length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/upload-image — Custom PNG/JPG/WebP upload -> sharp WebP -> Supabase Storage
  router.post('/upload-image', upload.single('image'), async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const entityId = req.body?.entityId;

      if (!entityId) {
        return res.status(400).json({ error: 'entityId is required.' });
      }
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'An image file (PNG, JPG, or WebP) is required.' });
      }

      const { data: entity, error: fetchErr } = await db
        .from('entities')
        .select('*')
        .eq('id', entityId)
        .single();

      if (fetchErr || !entity) {
        return res.status(404).json({
          error: fetchErr
            ? formatSupabaseError(fetchErr, supabaseService.schema)
            : 'Entity not found.',
        });
      }

      if (entity.metadata_json?.imageLocked) {
        return res.status(423).json({
          error: 'This image is locked. Unlock it first before replacing it.',
        });
      }

      const { buffer: webpBuffer, info } = await compressToWebp(req.file.buffer);

      const { publicUrl } = await supabaseService.uploadWebpAsset({
        bookId: entity.book_id,
        assetKey: `${entity.entity_type}-${entity.id}`,
        webpBuffer,
      });

      const { data: updatedEntity, error: updateErr } = await db
        .from('entities')
        .update({
          image_url: publicUrl,
          is_custom_image: true,
        })
        .eq('id', entity.id)
        .select('*')
        .single();

      if (updateErr) {
        return res.status(500).json({
          error: formatSupabaseError(updateErr, supabaseService.schema),
        });
      }

      res.json({
        entity: updatedEntity,
        image: {
          url: publicUrl,
          format: 'webp',
          width: info.width,
          height: info.height,
          bytes: webpBuffer.length,
          isCustom: true,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/entities/:entityId/image-lock — Lock or unlock an entity image against replacement
  router.patch('/entities/:entityId/image-lock', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { entityId } = req.params;
      const locked = Boolean(req.body?.locked);

      if (!entityId) {
        return res.status(400).json({ error: 'entityId is required.' });
      }

      const { data: entity, error: fetchErr } = await db
        .from('entities')
        .select('*')
        .eq('id', entityId)
        .single();

      if (fetchErr || !entity) {
        return res.status(404).json({
          error: fetchErr
            ? formatSupabaseError(fetchErr, supabaseService.schema)
            : 'Entity not found.',
        });
      }

      const prevMeta =
        entity.metadata_json && typeof entity.metadata_json === 'object'
          ? entity.metadata_json
          : {};

      const { data: updatedEntity, error: updateErr } = await db
        .from('entities')
        .update({
          metadata_json: {
            ...prevMeta,
            imageLocked: locked,
          },
        })
        .eq('id', entity.id)
        .select('*')
        .single();

      if (updateErr) {
        return res.status(500).json({
          error: formatSupabaseError(updateErr, supabaseService.schema),
        });
      }

      res.json({ entity: updatedEntity });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
