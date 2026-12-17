import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { envConfig } from './config/env.js';
import { createSupabaseService } from './services/supabase.js';
import { createGeminiService } from './services/gemini.js';
import { createBooksRouter } from './routes/books.js';
import { createAnalysisRouter } from './routes/analysis.js';
import { createImagesRouter } from './routes/images.js';
import { createWorkshopRouter } from './routes/workshop.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CLIENT_DIST = path.resolve(__dirname, '../client/dist');

export function createApp({
  config = envConfig,
  supabaseService = createSupabaseService(config),
  geminiService = createGeminiService(config),
  clientDistDir = DEFAULT_CLIENT_DIST,
} = {}) {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: false,
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Health & environment diagnostics
  app.get('/api/health', (_req, res) => {
    const hasAppsScript = Boolean(config.googleAppsScriptUrl);
    const hasGoogleClientId = Boolean(config.googleClientId);
    const configuredImagePassword =
      config?.imageGenPassword !== undefined
        ? config.imageGenPassword
        : process.env.IMAGE_GEN_PASSWORD;
    res.json({
      status: 'ok',
      environment: config.nodeEnv,
      schema: config.supabaseSchema,
      bucket: config.supabaseBucketName,
      googleClientId: config.googleClientId || '',
      googleAppsScriptConfigured: hasAppsScript,
      imageGenPasswordConfigured: Boolean(String(configuredImagePassword || '').trim()),
      configured: {
        supabase: supabaseService.configured,
        gemini: geminiService.configured,
        googleDocs: hasAppsScript || hasGoogleClientId,
      },
      missingEnvVars: config.missingEnvVars,
    });
  });

  app.use('/api/books', createBooksRouter({ supabaseService }));
  app.use('/api/analyze-chapter', createAnalysisRouter({ supabaseService, geminiService }));
  app.use('/api/workshop', createWorkshopRouter({ supabaseService, geminiService, config }));
  app.use('/api', createImagesRouter({ supabaseService, geminiService, config }));

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built React frontend in production (or whenever client/dist is built)
  const indexHtmlPath = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(
      express.static(clientDistDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('/assets/*', (_req, res) => {
      res.status(404).type('text/plain').send('Asset not found. Please refresh the page.');
    });
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(indexHtmlPath);
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Story Architect API',
        status: 'running',
        note: 'Frontend bundle not built yet. Run "npm run build" or use the Vite dev server.',
      });
    });
  }

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    const statusCode = err?.statusCode || (err?.name === 'MulterError' ? 400 : 500);
    const message =
      err?.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded image exceeds the 15 MB limit.'
        : err?.message || 'Internal server error.';

    if (statusCode >= 500 && config.nodeEnv !== 'test') {
      console.error('[Story Architect API Error]', err);
    }

    res.status(statusCode).json({ error: message });
  });

  return app;
}
