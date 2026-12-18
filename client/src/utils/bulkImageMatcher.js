const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const SUPPORTED_IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;

const ENTITY_TYPE_LABELS = {
  character: 'Character',
  character_variant: 'Character Variant',
  location: 'Location',
  item: 'Item',
  setting: 'Setting',
  plot_scene: 'Plot Scene',
  achievement: 'Achievement',
};

const ENTITY_TYPE_SORT_ORDER = {
  character: 1,
  character_variant: 2,
  location: 3,
  item: 4,
  setting: 5,
  plot_scene: 6,
  achievement: 7,
};

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeMatchSlug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function stripFileExtension(filename) {
  const base = String(filename || '').split(/[\\/]/).pop() || '';
  return base.replace(/\.[^.]+$/, '');
}

export function formatEntityTypeLabel(entityType) {
  const key = String(entityType || '').trim().toLowerCase();
  if (ENTITY_TYPE_LABELS[key]) return ENTITY_TYPE_LABELS[key];
  if (!key) return 'Entity';
  return key
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatEntityDisplayLabel(entity) {
  if (!entity) return '';
  const typeLabel = formatEntityTypeLabel(entity.entity_type);
  const name = String(entity.name || 'Unnamed').trim();
  return `${typeLabel}: ${name}`;
}

export function isSupportedImageUploadFile(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase().trim();
  if (mime) {
    return SUPPORTED_IMAGE_MIME_TYPES.has(mime);
  }
  const filename = String(file.name || '').trim();
  return SUPPORTED_IMAGE_EXTENSIONS.test(filename);
}

export function sortEntitiesForAssignment(entities = []) {
  return [...(entities || [])].sort((a, b) => {
    const orderA = ENTITY_TYPE_SORT_ORDER[String(a.entity_type || '').toLowerCase()] ?? 99;
    const orderB = ENTITY_TYPE_SORT_ORDER[String(b.entity_type || '').toLowerCase()] ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    const chA = Number(a.first_chapter_number) || 0;
    const chB = Number(b.first_chapter_number) || 0;
    if (chA !== chB) return chA - chB;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

function stripDuplicateTypeFromFileSlug(fileSlug, typeSlug) {
  if (!fileSlug || !typeSlug) return fileSlug;

  let result = fileSlug;
  const doublePrefix = `${typeSlug}_${typeSlug}_`;
  while (result.startsWith(doublePrefix)) {
    result = result.slice(typeSlug.length + 1);
  }

  if (result.startsWith(`${typeSlug}_`) && result.endsWith(`_${typeSlug}`)) {
    const trimmed = result.slice(0, -(typeSlug.length + 1));
    if (trimmed.length > typeSlug.length) {
      result = trimmed;
    }
  }

  if (typeSlug === 'plot_scene' && result.startsWith('plot_scene_')) {
    for (const suffix of ['_plot_scene', '_plot', '_scene']) {
      if (result.endsWith(suffix) && result.length > 'plot_scene'.length + suffix.length) {
        result = result.slice(0, -suffix.length);
        break;
      }
    }
  }

  return result;
}

function stripTypeWordsFromNameSlug(nameSlug, typeSlug) {
  if (!nameSlug || !typeSlug) return nameSlug;

  let result = nameSlug;
  const suffixes =
    typeSlug === 'plot_scene' ? ['plot_scene', 'plot', 'scene'] : [typeSlug];

  let changed = true;
  while (changed) {
    changed = false;
    for (const word of suffixes) {
      if (result.startsWith(`${word}_`) && result.length > word.length + 1) {
        result = result.slice(word.length + 1);
        changed = true;
      }
      if (result.endsWith(`_${word}`) && result.length > word.length + 1) {
        result = result.slice(0, -(word.length + 1));
        changed = true;
      }
    }
  }

  return result;
}

export function extractChapterNumberFromFilename(filename) {
  const rawStem = stripFileExtension(filename);
  const fileSlug = normalizeMatchSlug(rawStem);
  const match =
    fileSlug.match(/(?:^|_)chapter[_-]?(\d+)(?:$|_)/i) ||
    rawStem.match(/chapter[\s_-]?(\d+)/i);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function findChapterEntityByTypeAndNumber(orderedEntities, targetType, chapterNumber) {
  const candidates = orderedEntities.filter(
    (ent) => String(ent?.entity_type || '').trim().toLowerCase() === targetType
  );
  if (candidates.length === 0) return null;

  // Prefer entities whose explicit name mentions Chapter N (handles prologue chapter-number shifts)
  const byName = candidates.find((ent) => {
    const match = String(ent?.name || '').match(/chapter[\s_-]?(\d+)/i);
    return match && Number.parseInt(match[1], 10) === chapterNumber;
  });
  if (byName) return byName;

  // Fallback to stored chapterNumber metadata / first_chapter_number
  return (
    candidates.find((ent) => {
      const num = Number(ent?.metadata_json?.chapterNumber || ent?.first_chapter_number);
      return Number.isFinite(num) && num === chapterNumber;
    }) || null
  );
}

export function createEntityMatcherIndex(entities = []) {
  const orderedEntities = sortEntitiesForAssignment(entities);
  const byTypeAndName = new Map();
  const byName = new Map();
  const byChapterNameSlot = new Map();
  const byChapterMetaSlot = new Map();
  const byIdExact = new Map();
  const byIdSlug = new Map();
  const longIdEntries = [];
  const entityTypes = new Set();

  for (const ent of orderedEntities) {
    const normType = normalizeMatchSlug(ent?.entity_type);
    const normName = normalizeMatchSlug(ent?.name);
    if (normType) entityTypes.add(normType);

    const cleanName = stripTypeWordsFromNameSlug(normName, normType);
    const fullSlug = [normType, normName].filter(Boolean).join('_');
    const cleanFullSlug = [normType, cleanName].filter(Boolean).join('_');

    if (fullSlug && !byTypeAndName.has(fullSlug)) {
      byTypeAndName.set(fullSlug, ent);
    }
    if (cleanFullSlug && !byTypeAndName.has(cleanFullSlug)) {
      byTypeAndName.set(cleanFullSlug, ent);
    }

    if (normName && !byName.has(normName)) {
      byName.set(normName, ent);
    }

    if (normType === 'setting' || normType === 'plot_scene') {
      const nameMatch = String(ent?.name || '').match(/chapter[\s_-]?(\d+)/i);
      if (nameMatch) {
        const chNum = Number.parseInt(nameMatch[1], 10);
        if (Number.isFinite(chNum) && chNum > 0) {
          const slotKey = `${normType}::${chNum}`;
          if (!byChapterNameSlot.has(slotKey)) byChapterNameSlot.set(slotKey, ent);
        }
      }
      const metaChNum = Number(ent?.metadata_json?.chapterNumber || ent?.first_chapter_number);
      if (Number.isFinite(metaChNum) && metaChNum > 0) {
        const slotKey = `${normType}::${metaChNum}`;
        if (!byChapterMetaSlot.has(slotKey)) byChapterMetaSlot.set(slotKey, ent);
      }
    }

    const idRaw = String(ent?.id ?? '').trim().toLowerCase();
    const idSlug = normalizeMatchSlug(idRaw);
    if (idRaw && !byIdExact.has(idRaw)) {
      byIdExact.set(idRaw, ent);
    }
    if (idSlug && !byIdSlug.has(idSlug)) {
      byIdSlug.set(idSlug, ent);
    }
    if (idRaw.length >= 8 || idSlug.length >= 8) {
      longIdEntries.push({ idRaw, idSlug, ent });
    }
  }

  return {
    orderedEntities,
    entityTypes: Array.from(entityTypes),
    byTypeAndName,
    byName,
    byChapterNameSlot,
    byChapterMetaSlot,
    byIdExact,
    byIdSlug,
    longIdEntries,
  };
}

export function matchFilenameWithIndex(filename, index) {
  const rawStem = stripFileExtension(filename);
  const rawStemLower = rawStem.trim().toLowerCase();
  const fileSlug = normalizeMatchSlug(rawStem);

  if ((!fileSlug && !rawStemLower) || !index || index.orderedEntities.length === 0) {
    return { entity: null, matchMethod: null };
  }

  // Pass 1: O(1) lookup on {normalized_type}_{normalized_name} (handling duplicate type words)
  const directTypeMatch = index.byTypeAndName.get(fileSlug);
  if (directTypeMatch) {
    return { entity: directTypeMatch, matchMethod: 'type_and_name' };
  }
  for (const typeSlug of index.entityTypes) {
    const cleanFileSlug = stripDuplicateTypeFromFileSlug(fileSlug, typeSlug);
    if (cleanFileSlug !== fileSlug) {
      const cleanMatch = index.byTypeAndName.get(cleanFileSlug);
      if (cleanMatch && normalizeMatchSlug(cleanMatch.entity_type) === typeSlug) {
        return { entity: cleanMatch, matchMethod: 'type_and_name' };
      }
    }
  }

  // Pass 2: Extract chapter number for Setting & Plot Scene slots
  const chapterNumber = extractChapterNumberFromFilename(filename);
  if (chapterNumber !== null) {
    const tokens = new Set(fileSlug.split('_').filter(Boolean));
    const hasSetting = tokens.has('setting');
    const hasPlotOrScene =
      tokens.has('plot') ||
      tokens.has('scene') ||
      fileSlug.includes('plot_scene') ||
      fileSlug.includes('plotscene');

    let targetType = null;
    if (hasPlotOrScene && !hasSetting) {
      targetType = 'plot_scene';
    } else if (hasSetting && !hasPlotOrScene) {
      targetType = 'setting';
    } else if (hasPlotOrScene && hasSetting) {
      targetType = fileSlug.startsWith('plot') || fileSlug.startsWith('scene')
        ? 'plot_scene'
        : 'setting';
    }

    if (targetType) {
      const slotKey = `${targetType}::${chapterNumber}`;
      const matchedChapterEntity =
        index.byChapterNameSlot.get(slotKey) || index.byChapterMetaSlot.get(slotKey) || null;
      if (matchedChapterEntity) {
        return { entity: matchedChapterEntity, matchMethod: 'chapter_slot' };
      }
    }
  }

  // Pass 3: O(1) fallback lookup on {normalized_name}
  const nameMatch = index.byName.get(fileSlug);
  if (nameMatch) {
    return { entity: nameMatch, matchMethod: 'name' };
  }

  // Pass 4: Fallback lookup if entity id is present in the filename
  const exactIdMatch = index.byIdExact.get(rawStemLower) || index.byIdSlug.get(fileSlug);
  if (exactIdMatch) {
    return { entity: exactIdMatch, matchMethod: 'id' };
  }

  const slugTokens = fileSlug.split('_').filter(Boolean);
  for (const tok of slugTokens) {
    const tokenMatch = index.byIdSlug.get(tok);
    if (tokenMatch) {
      return { entity: tokenMatch, matchMethod: 'id' };
    }
  }

  for (const entry of index.longIdEntries) {
    if (
      (entry.idRaw.length >= 8 && rawStemLower.includes(entry.idRaw)) ||
      (entry.idSlug.length >= 8 && fileSlug.includes(entry.idSlug))
    ) {
      return { entity: entry.ent, matchMethod: 'id' };
    }
  }

  return { entity: null, matchMethod: null };
}

/**
 * Matches an uploaded image filename against a book's entities:
 * 1. Exact match on `{normalized_type}_{normalized_name}` (with duplicate leading/trailing type words stripped)
 * 2. Chapter N `setting` / `plot_scene` match via `/chapter[_-]?(\d+)/i`
 * 3. Exact match on `{normalized_name}`
 * 4. Entity `id` present in the filename
 */
export function matchFilenameToEntity(filename, entities = []) {
  if (!Array.isArray(entities) || entities.length === 0) {
    return { entity: null, matchMethod: null };
  }
  const index = createEntityMatcherIndex(entities);
  return matchFilenameWithIndex(filename, index);
}

export function isEntityLocked(entity) {
  return Boolean(entity?.metadata_json?.imageLocked);
}

export function entityHasImage(entity) {
  if (!entity) return false;
  const rawUrl = entity.image_url ?? entity.imageUrl ?? '';
  return String(rawUrl).trim().length > 0;
}

export function getEntitySlotProtection(entity) {
  if (!entity) {
    return {
      isLocked: false,
      hasExistingImage: false,
      defaultIncluded: false,
      canToggle: false,
      protectionStatus: 'unmatched',
    };
  }
  if (isEntityLocked(entity)) {
    return {
      isLocked: true,
      hasExistingImage: entityHasImage(entity),
      defaultIncluded: false,
      canToggle: false,
      protectionStatus: 'locked',
    };
  }
  if (entityHasImage(entity)) {
    return {
      isLocked: false,
      hasExistingImage: true,
      defaultIncluded: false,
      canToggle: true,
      protectionStatus: 'has_image',
    };
  }
  return {
    isLocked: false,
    hasExistingImage: false,
    defaultIncluded: true,
    canToggle: true,
    protectionStatus: 'empty',
  };
}

export function buildMatchedFileRow(file, index, matcherIndex, keySuffix = '') {
  const supported = isSupportedImageUploadFile(file);
  const { entity, matchMethod } = matchFilenameWithIndex(file?.name || '', matcherIndex);
  const matchedEntityId = entity?.id ? String(entity.id) : '';
  const protection = getEntitySlotProtection(entity);

  return {
    key: `${file?.name || 'file'}-${file?.size || 0}-${file?.lastModified || index}-${index}${keySuffix}`,
    file,
    filename: String(file?.name || ''),
    supported,
    matchedEntityId,
    autoMatchedEntityId: matchedEntityId,
    matchMethod,
    included: Boolean(supported && protection.defaultIncluded),
    forceOverwrite: false,
  };
}

export function matchFilesToEntities(files = [], entities = []) {
  const matcherIndex = createEntityMatcherIndex(entities);
  return Array.from(files || []).map((file, index) =>
    buildMatchedFileRow(file, index, matcherIndex)
  );
}

export function yieldToMainThread(delayMs = 16) {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, Number(delayMs) || 0));
  });
}

export async function matchFilesToEntitiesAsync(
  files = [],
  entities = [],
  { chunkSize = 100, onProgress, signal, keySuffix = '' } = {}
) {
  const list = Array.from(files || []);
  const total = list.length;
  const matcherIndex = createEntityMatcherIndex(entities);
  const results = [];
  const safeChunkSize = Math.max(10, Number(chunkSize) || 100);

  for (let start = 0; start < total; start += safeChunkSize) {
    if (signal?.aborted) break;
    const end = Math.min(total, start + safeChunkSize);
    for (let i = start; i < end; i += 1) {
      results.push(buildMatchedFileRow(list[i], i, matcherIndex, keySuffix));
    }
    onProgress?.({ matched: end, total });
    if (end < total) {
      await yieldToMainThread(0);
    }
  }

  return results;
}

export function chunkArray(items = [], batchSize = 15) {
  const list = Array.isArray(items) ? items : Array.from(items || []);
  const size = Math.max(1, Math.floor(Number(batchSize) || 15));
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
}

export function shouldSkipBatchRow(row, entity) {
  if (!row) return { skip: true, reason: 'missing_row' };
  if (row.status === 'uploaded') return { skip: true, reason: 'already_uploaded' };
  if (!row.supported) return { skip: true, reason: 'unsupported' };
  if (!row.matchedEntityId || !entity) return { skip: true, reason: 'unmatched' };
  if (isEntityLocked(entity)) return { skip: true, reason: 'locked' };
  if (!row.included) return { skip: true, reason: 'excluded' };
  if (entityHasImage(entity) && !row.forceOverwrite) {
    return { skip: true, reason: 'already_has_image' };
  }
  return { skip: false, reason: null };
}

/**
 * Processes items in small sequential batches with a short async yield between batches,
 * invoking onBatchComplete immediately after each batch so progress persists incrementally.
 */
export async function runImageBatchQueue({
  items = [],
  batchSize = 15,
  yieldMs = 25,
  shouldSkip,
  processItem,
  onBatchComplete,
  onProgress,
  signal,
} = {}) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const batches = chunkArray(list, batchSize);
  const totalBatches = batches.length;

  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;
  let cancelled = false;

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx += 1) {
    if (signal?.aborted) {
      cancelled = true;
      break;
    }

    const batch = batches[batchIdx];
    const batchResults = [];

    for (const item of batch) {
      if (signal?.aborted) {
        cancelled = true;
        break;
      }

      const skipCheck = shouldSkip ? shouldSkip(item) : { skip: false, reason: null };
      if (skipCheck?.skip) {
        skipped += 1;
        processed += 1;
        batchResults.push({ item, status: 'skipped', reason: skipCheck.reason || 'skipped' });
        onProgress?.({
          processed,
          total,
          succeeded,
          failed,
          skipped,
          batchIndex: batchIdx + 1,
          totalBatches,
        });
        continue;
      }

      try {
        const result = await processItem(item, signal);
        succeeded += 1;
        processed += 1;
        batchResults.push({ item, status: 'uploaded', result });
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          cancelled = true;
          break;
        }
        failed += 1;
        processed += 1;
        batchResults.push({ item, status: 'error', error: err });
      }

      onProgress?.({
        processed,
        total,
        succeeded,
        failed,
        skipped,
        batchIndex: batchIdx + 1,
        totalBatches,
      });
    }

    if (batchResults.length > 0) {
      await onBatchComplete?.({
        results: batchResults,
        processed,
        total,
        succeeded,
        failed,
        skipped,
        batchIndex: batchIdx + 1,
        totalBatches,
        cancelled,
      });
    }

    if (cancelled || signal?.aborted) {
      cancelled = true;
      break;
    }

    if (batchIdx < batches.length - 1 && yieldMs > 0) {
      await yieldToMainThread(yieldMs);
    }
  }

  return {
    processed,
    total,
    succeeded,
    failed,
    skipped,
    cancelled,
  };
}

function abortableDelay(delayMs, signal) {
  const ms = Math.max(0, Number(delayMs) || 0);
  if (ms === 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timerId);
      resolve();
    };
    const timerId = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

/**
 * Processes items using a client-side concurrency queue (default max 5 concurrent uploads).
 * Automatically retries a failed item once before recording failure and moving on,
 * supports live pause/resume and cancellation, and flushes completed items in chunks.
 */
export async function runImageConcurrencyQueue({
  items = [],
  concurrency = 5,
  commitChunkSize = 10,
  yieldMs = 20,
  maxRetries = 1,
  retryDelayMs = 250,
  shouldSkip,
  processItem,
  onBatchComplete,
  onProgress,
  isPaused,
  waitUntilResumed,
  shouldCancel,
  signal,
} = {}) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const safeConcurrency = Math.max(1, Math.min(20, Math.floor(Number(concurrency) || 5)));
  const safeCommitChunkSize = Math.max(1, Math.floor(Number(commitChunkSize) || 10));
  const safeYieldMs = Math.max(0, Number(yieldMs) || 0);
  const safeRetries = Math.max(0, Math.floor(Number(maxRetries ?? 1)));
  const safeRetryDelayMs = Math.max(0, Number(retryDelayMs ?? 250));

  let nextIndex = 0;
  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;
  let retries = 0;
  let activeCount = 0;
  let cancelled = false;

  const pendingResults = [];
  let flushChain = Promise.resolve();

  const emitProgress = () => {
    onProgress?.({
      processed,
      total,
      succeeded,
      failed,
      skipped,
      retries,
      activeCount,
      paused: Boolean(isPaused?.()),
    });
  };

  const enqueueFlush = (force = false) => {
    if (pendingResults.length === 0) return flushChain;
    if (!force && pendingResults.length < safeCommitChunkSize) return flushChain;
    const snapshot = pendingResults.splice(0, pendingResults.length);
    if (snapshot.length === 0) return flushChain;
    flushChain = flushChain.then(() =>
      onBatchComplete?.({
        results: snapshot,
        processed,
        total,
        succeeded,
        failed,
        skipped,
        retries,
        cancelled,
      })
    );
    return flushChain;
  };

  const worker = async () => {
    while (true) {
      if (signal?.aborted || shouldCancel?.()) {
        cancelled = true;
        break;
      }

      if (isPaused?.()) {
        await enqueueFlush(true);
        emitProgress();
        if (waitUntilResumed) {
          await waitUntilResumed(signal);
        } else {
          await abortableDelay(50, signal);
        }
        if (signal?.aborted || shouldCancel?.()) {
          cancelled = true;
          break;
        }
        emitProgress();
        continue;
      }

      const currentIdx = nextIndex;
      if (currentIdx >= list.length) {
        break;
      }
      nextIndex += 1;

      const item = list[currentIdx];
      const skipCheck = shouldSkip ? shouldSkip(item) : { skip: false, reason: null };
      if (skipCheck?.skip) {
        skipped += 1;
        processed += 1;
        pendingResults.push({ item, status: 'skipped', reason: skipCheck.reason || 'skipped' });
        await enqueueFlush(Boolean(isPaused?.() || shouldCancel?.()));
        emitProgress();
        continue;
      }

      activeCount += 1;
      emitProgress();

      let attempt = 0;
      let retried = false;
      try {
        while (true) {
          if (signal?.aborted) {
            cancelled = true;
            break;
          }

          try {
            const result = await processItem(item, signal);
            succeeded += 1;
            processed += 1;
            pendingResults.push({ item, status: 'uploaded', result, retried });
            break;
          } catch (err) {
            if (err?.name === 'AbortError' || signal?.aborted) {
              cancelled = true;
              break;
            }
            if (!shouldCancel?.() && attempt < safeRetries) {
              attempt += 1;
              retried = true;
              retries += 1;
              emitProgress();
              if (safeRetryDelayMs > 0) {
                await abortableDelay(safeRetryDelayMs, signal);
              }
              continue;
            }
            failed += 1;
            processed += 1;
            pendingResults.push({ item, status: 'error', error: err, retried });
            break;
          }
        }
      } finally {
        activeCount = Math.max(0, activeCount - 1);
      }

      await enqueueFlush(Boolean(isPaused?.() || shouldCancel?.()));
      emitProgress();

      if (cancelled || signal?.aborted || shouldCancel?.()) {
        cancelled = true;
        break;
      }

      if (safeYieldMs > 0 && currentIdx % safeConcurrency === safeConcurrency - 1) {
        await abortableDelay(safeYieldMs, signal);
      }
    }
  };

  if (list.length > 0) {
    const workerCount = Math.min(safeConcurrency, list.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  await enqueueFlush(true);
  emitProgress();

  return {
    processed,
    total,
    succeeded,
    failed,
    skipped,
    retries,
    cancelled,
  };
}

