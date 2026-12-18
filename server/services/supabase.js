import { createClient } from '@supabase/supabase-js';

export function isMissingColumnError(error, columnPattern = null) {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || error || '');
  const isColErr =
    code === '42703' ||
    code === 'PGRST204' ||
    (/column/i.test(message) && /(does not exist|could not find)/i.test(message));
  if (!isColErr) return false;
  if (!columnPattern) return true;
  return columnPattern.test(message);
}

export function formatSupabaseError(error, schemaName = 'story_architect') {
  if (!error) return 'Unknown Supabase error.';
  const code = error.code || '';
  const message = error.message || String(error);

  if (code === 'PGRST106' || message.includes('Invalid schema')) {
    return (
      `Supabase schema "${schemaName}" is not exposed in your Data API. ` +
      `Run supabase/schema.sql and add "${schemaName}" under Supabase Dashboard → ` +
      `Project Settings → API → Exposed schemas.`
    );
  }

  if (isMissingColumnError(error)) {
    return (
      `A database column is missing in schema "${schemaName}" (${message}). ` +
      `Please run the latest SQL migration in supabase/migrations/ in your Supabase SQL Editor.`
    );
  }

  if (code === '42P01' || message.includes('does not exist')) {
    return (
      `Required tables in schema "${schemaName}" were not found. ` +
      `Please run supabase/schema.sql in the Supabase SQL Editor.`
    );
  }

  if (code === '42501' || message.includes('permission denied')) {
    return (
      `Permission denied for schema "${schemaName}". ` +
      `Ensure all GRANT statements in supabase/schema.sql have been executed.`
    );
  }

  return message;
}

/**
 * Fetches all matching rows across PostgREST 1,000-row page limits.
 * Pass a factory returning a fresh query builder with deterministic ordering.
 */
export async function fetchAllRows(buildQuery, pageSize = 1000) {
  const all = [];
  let from = 0;

  while (true) {
    const query = buildQuery();
    const { data, error } =
      typeof query?.range === 'function'
        ? await query.range(from, from + pageSize - 1)
        : await query;

    if (error) {
      return { data: null, error };
    }

    const batch = Array.isArray(data) ? data : [];
    all.push(...batch);

    if (typeof query?.range !== 'function' || batch.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return { data: all, error: null };
}

export function createSupabaseService(config) {
  if (!config.hasSupabaseConfig) {
    return {
      configured: false,
      schema: config.supabaseSchema,
      bucketName: config.supabaseBucketName,
      client: null,
      requireClient() {
        const err = new Error(
          'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your environment.'
        );
        err.statusCode = 503;
        throw err;
      },
      async uploadWebpAsset() {
        this.requireClient();
      },
      async deleteBookAssets() {
        return;
      },
    };
  }

  const client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    db: {
      schema: config.supabaseSchema || 'story_architect',
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const bucketName = config.supabaseBucketName || 'story-assets';
  const schema = config.supabaseSchema || 'story_architect';

  return {
    configured: true,
    schema,
    bucketName,
    client,
    requireClient() {
      return client;
    },
    async uploadWebpAsset({ bookId, assetKey, webpBuffer }) {
      const safeKey = String(assetKey).replace(/[^a-zA-Z0-9_-]/g, '_');
      const objectPath = `${bookId}/${safeKey}.webp`;

      const { error: uploadError } = await client.storage
        .from(bucketName)
        .upload(objectPath, webpBuffer, {
          contentType: 'image/webp',
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadError) {
        const err = new Error(
          `Supabase Storage upload failed for bucket "${bucketName}": ${uploadError.message}`
        );
        err.statusCode = 502;
        throw err;
      }

      const { data } = client.storage.from(bucketName).getPublicUrl(objectPath);
      const cacheBuster = Date.now();
      return {
        path: objectPath,
        publicUrl: `${data.publicUrl}?v=${cacheBuster}`,
      };
    },
    async deleteBookAssets(bookId) {
      try {
        const { data: files, error } = await client.storage
          .from(bucketName)
          .list(String(bookId), { limit: 1000 });
        if (error || !files || files.length === 0) return;
        const paths = files.map((file) => `${bookId}/${file.name}`);
        await client.storage.from(bucketName).remove(paths);
      } catch {
        // Non-fatal cleanup
      }
    },
  };
}
