import dotenv from 'dotenv';

dotenv.config();

export function loadEnvConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '3001', 10) || 3001;
  const nodeEnv = env.NODE_ENV || 'development';
  const geminiApiKey = (env.GEMINI_API_KEY || '').trim();
  const geminiTextModel = (
    env.GEMINI_MODEL ||
    env.GEMINI_TEXT_MODEL ||
    'gemini-3.5-flash-lite'
  ).trim();
  const geminiImageModel = (env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image').trim();
  const supabaseUrl = (env.SUPABASE_URL || '').trim();
  const supabaseServiceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const supabaseBucketName = (env.SUPABASE_BUCKET_NAME || 'story-assets').trim();
  const supabaseSchema = (env.SUPABASE_SCHEMA || 'story_architect').trim();
  const googleClientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const googleAppsScriptUrl = (env.GOOGLE_APPS_SCRIPT_URL || '').trim();
  const imageGenPassword = String(env.IMAGE_GEN_PASSWORD || '').trim();

  const missingSupabase = [];
  if (!supabaseUrl) missingSupabase.push('SUPABASE_URL');
  if (!supabaseServiceRoleKey) missingSupabase.push('SUPABASE_SERVICE_ROLE_KEY');

  const missingGemini = [];
  if (!geminiApiKey) missingGemini.push('GEMINI_API_KEY');

  return {
    port,
    nodeEnv,
    isProduction: nodeEnv === 'production',
    geminiApiKey,
    geminiTextModel,
    geminiImageModel,
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseBucketName,
    supabaseSchema,
    googleClientId,
    googleAppsScriptUrl,
    imageGenPassword,
    hasSupabaseConfig: missingSupabase.length === 0,
    hasGeminiConfig: missingGemini.length === 0,
    missingEnvVars: [...missingSupabase, ...missingGemini],
  };
}

export const envConfig = loadEnvConfig();
