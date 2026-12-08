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

export function createImagesRouter({ supabaseService, geminiService }) {
  const router = Router();

  // POST /api/generate-image — Gemini image generation -> sharp WebP -> Supabase Storage
  router.post('/generate-image', async (req, res, next) => {
    try {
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

  return router;
}
