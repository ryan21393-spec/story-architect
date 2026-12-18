import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkArray,
  entityHasImage,
  extractChapterNumberFromFilename,
  formatEntityDisplayLabel,
  getEntitySlotProtection,
  isEntityLocked,
  isSupportedImageUploadFile,
  matchFilenameToEntity,
  matchFilesToEntities,
  matchFilesToEntitiesAsync,
  normalizeMatchSlug,
  runImageBatchQueue,
  runImageConcurrencyQueue,
  shouldSkipBatchRow,
  stripFileExtension,
} from '../src/utils/bulkImageMatcher.js';

const SAMPLE_ENTITIES = [
  {
    id: '550e8400-e29b-41d4-a716-446655440000',
    entity_type: 'character',
    name: 'John Doe',
    first_chapter_number: 1,
  },
  {
    id: 'ent-variant-john',
    entity_type: 'character_variant',
    name: 'John Doe',
    first_chapter_number: 5,
  },
  {
    id: 'loc-beacon-1',
    entity_type: 'location',
    name: 'Ashpoint Lighthouse',
    first_chapter_number: 1,
  },
  {
    id: 'item-key-2',
    entity_type: 'item',
    name: "Captain's Brass Key",
    first_chapter_number: 2,
  },
  {
    id: 'setting-ch1',
    entity_type: 'setting',
    name: 'Chapter 1 Setting',
    first_chapter_number: 1,
    metadata_json: { chapterNumber: 1 },
  },
  {
    id: 'setting-ch14',
    entity_type: 'setting',
    name: 'Chapter 14 Setting',
    first_chapter_number: 14,
    metadata_json: { chapterNumber: 14 },
  },
  {
    id: 'plot-ch14',
    entity_type: 'plot_scene',
    name: 'Chapter 14 Plot Scene',
    first_chapter_number: 14,
    metadata_json: { chapterNumber: 14 },
  },
  {
    id: '1',
    entity_type: 'location',
    name: 'Dockyard',
    first_chapter_number: 3,
  },
];

test('normalizeMatchSlug and stripFileExtension follow Colab slug rule', () => {
  assert.equal(stripFileExtension('character_john_doe.png'), 'character_john_doe');
  assert.equal(stripFileExtension('dr._watson.v2.webp'), 'dr._watson.v2');
  assert.equal(normalizeMatchSlug('__John--Doe!!__'), 'john_doe');
  assert.equal(normalizeMatchSlug("Captain's Brass Key"), 'captain_s_brass_key');
});

test('matchFilenameToEntity prefers exact {normalized_type}_{normalized_name} match', () => {
  const charMatch = matchFilenameToEntity('character_john_doe.png', SAMPLE_ENTITIES);
  assert.equal(charMatch.entity?.id, '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(charMatch.matchMethod, 'type_and_name');

  const variantMatch = matchFilenameToEntity('character_variant_john_doe.webp', SAMPLE_ENTITIES);
  assert.equal(variantMatch.entity?.id, 'ent-variant-john');
  assert.equal(variantMatch.matchMethod, 'type_and_name');

  const itemMatch = matchFilenameToEntity('item_captain_s_brass_key.jpg', SAMPLE_ENTITIES);
  assert.equal(itemMatch.entity?.id, 'item-key-2');
  assert.equal(itemMatch.matchMethod, 'type_and_name');

  const settingMatch = matchFilenameToEntity('SETTING--Chapter 1 Setting.png', SAMPLE_ENTITIES);
  assert.equal(settingMatch.entity?.id, 'setting-ch1');
  assert.equal(settingMatch.matchMethod, 'type_and_name');
});

test('matchFilenameToEntity matches chapter setting and plot_scene files with duplicate type words or chapter_<N>', () => {
  assert.equal(extractChapterNumberFromFilename('setting_chapter_14_setting.png'), 14);
  assert.equal(extractChapterNumberFromFilename('chapter14-plot.webp'), 14);

  // Old Colab export naming (repeated type word)
  const dupSetting = matchFilenameToEntity('setting_chapter_14_setting.png', SAMPLE_ENTITIES);
  assert.equal(dupSetting.entity?.id, 'setting-ch14');

  const dupPlotScene = matchFilenameToEntity('plot_scene_chapter_14_plot_scene.png', SAMPLE_ENTITIES);
  assert.equal(dupPlotScene.entity?.id, 'plot-ch14');

  // Clean new Colab export naming (no repeated type word)
  const cleanSetting = matchFilenameToEntity('setting_chapter_14.png', SAMPLE_ENTITIES);
  assert.equal(cleanSetting.entity?.id, 'setting-ch14');

  const cleanPlotScene = matchFilenameToEntity('plot_scene_chapter_14.png', SAMPLE_ENTITIES);
  assert.equal(cleanPlotScene.entity?.id, 'plot-ch14');

  // Flexible chapter_<N> + keyword variations
  const shortSetting = matchFilenameToEntity('chapter14_setting_final.jpg', SAMPLE_ENTITIES);
  assert.equal(shortSetting.entity?.id, 'setting-ch14');
  assert.equal(shortSetting.matchMethod, 'chapter_slot');

  const shortPlot = matchFilenameToEntity('chapter-14-plot.png', SAMPLE_ENTITIES);
  assert.equal(shortPlot.entity?.id, 'plot-ch14');
  assert.equal(shortPlot.matchMethod, 'chapter_slot');

  const shortScene = matchFilenameToEntity('chapter_14_scene.webp', SAMPLE_ENTITIES);
  assert.equal(shortScene.entity?.id, 'plot-ch14');
  assert.equal(shortScene.matchMethod, 'chapter_slot');
});

test('matchFilenameToEntity falls back to {normalized_name} and entity id without short-id false positives', () => {
  const nameFallback = matchFilenameToEntity('ashpoint_lighthouse.png', SAMPLE_ENTITIES);
  assert.equal(nameFallback.entity?.id, 'loc-beacon-1');
  assert.equal(nameFallback.matchMethod, 'name');

  // Primary character wins over character_variant on untyped {name} fallback
  const untypedJohn = matchFilenameToEntity('john_doe.webp', SAMPLE_ENTITIES);
  assert.equal(untypedJohn.entity?.id, '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(untypedJohn.matchMethod, 'name');

  // Entity UUID embedded in filename
  const uuidEmbedded = matchFilenameToEntity(
    'render_550e8400-e29b-41d4-a716-446655440000_final.png',
    SAMPLE_ENTITIES
  );
  assert.equal(uuidEmbedded.entity?.id, '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(uuidEmbedded.matchMethod, 'id');

  // Short numeric ID '1' must NOT falsely match 'chapter_10.png'
  const noFalsePositive = matchFilenameToEntity('chapter_10.png', SAMPLE_ENTITIES);
  assert.equal(noFalsePositive.entity, null);
  assert.equal(noFalsePositive.matchMethod, null);

  // Exact token ID '1' DOES match 'entity_1.png'
  const shortTokenIdMatch = matchFilenameToEntity('entity_1.png', SAMPLE_ENTITIES);
  assert.equal(shortTokenIdMatch.entity?.id, '1');
  assert.equal(shortTokenIdMatch.matchMethod, 'id');
});

test('matchFilesToEntities flags unmatched/unsupported files and formats labels', () => {
  const files = [
    { name: 'character_john_doe.png', size: 1024, type: 'image/png', lastModified: 1 },
    { name: 'unknown_portrait.webp', size: 2048, type: 'image/webp', lastModified: 2 },
    { name: 'animated.gif', size: 512, type: 'image/gif', lastModified: 3 },
  ];

  const rows = matchFilesToEntities(files, SAMPLE_ENTITIES);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].matchedEntityId, '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(rows[0].supported, true);
  assert.equal(rows[1].matchedEntityId, '');
  assert.equal(rows[1].supported, true);
  assert.equal(rows[2].supported, false);

  assert.equal(formatEntityDisplayLabel(SAMPLE_ENTITIES[0]), 'Character: John Doe');
  assert.equal(formatEntityDisplayLabel(SAMPLE_ENTITIES[2]), 'Location: Ashpoint Lighthouse');
  assert.equal(
    isSupportedImageUploadFile({ name: 'photo.jpg', type: '' }),
    true
  );
  assert.equal(
    isSupportedImageUploadFile({ name: 'notes.txt', type: 'text/plain' }),
    false
  );
});

test('matchFilesToEntities protects locked and already-assigned entities from accidental overwrite', () => {
  const entitiesWithExisting = [
    {
      id: 'char-blank',
      entity_type: 'character',
      name: 'Blank Hero',
      image_url: null,
      metadata_json: {},
    },
    {
      id: 'char-existing',
      entity_type: 'character',
      name: 'Existing Hero',
      image_url: 'https://example.supabase.co/storage/v1/object/public/story-assets/hero.webp',
      metadata_json: { imageLocked: false },
    },
    {
      id: 'char-locked',
      entity_type: 'character',
      name: 'Locked Hero',
      image_url: 'https://example.supabase.co/storage/v1/object/public/story-assets/locked.webp',
      metadata_json: { imageLocked: true },
    },
    {
      id: 'setting-locked-empty',
      entity_type: 'setting',
      name: 'Chapter 2 Setting',
      first_chapter_number: 2,
      image_url: '',
      metadata_json: { chapterNumber: 2, imageLocked: true },
    },
  ];

  assert.equal(isEntityLocked(entitiesWithExisting[2]), true);
  assert.equal(isEntityLocked(entitiesWithExisting[1]), false);
  assert.equal(entityHasImage(entitiesWithExisting[0]), false);
  assert.equal(entityHasImage(entitiesWithExisting[1]), true);

  assert.deepEqual(getEntitySlotProtection(entitiesWithExisting[0]), {
    isLocked: false,
    hasExistingImage: false,
    defaultIncluded: true,
    canToggle: true,
    protectionStatus: 'empty',
  });
  assert.deepEqual(getEntitySlotProtection(entitiesWithExisting[1]), {
    isLocked: false,
    hasExistingImage: true,
    defaultIncluded: false,
    canToggle: true,
    protectionStatus: 'has_image',
  });
  assert.deepEqual(getEntitySlotProtection(entitiesWithExisting[2]), {
    isLocked: true,
    hasExistingImage: true,
    defaultIncluded: false,
    canToggle: false,
    protectionStatus: 'locked',
  });

  const rows = matchFilesToEntities(
    [
      { name: 'character_blank_hero.png', size: 100, type: 'image/png', lastModified: 1 },
      { name: 'character_existing_hero.png', size: 100, type: 'image/png', lastModified: 2 },
      { name: 'character_locked_hero.png', size: 100, type: 'image/png', lastModified: 3 },
      { name: 'setting_chapter_2_setting.png', size: 100, type: 'image/png', lastModified: 4 },
      { name: 'unmatched_extra.png', size: 100, type: 'image/png', lastModified: 5 },
    ],
    entitiesWithExisting
  );

  // Blank slot: checked by default
  assert.equal(rows[0].matchedEntityId, 'char-blank');
  assert.equal(rows[0].included, true);

  // Already has image (unlocked): matched, but unchecked by default so user opts in
  assert.equal(rows[1].matchedEntityId, 'char-existing');
  assert.equal(rows[1].included, false);

  // Locked (with image): matched, unchecked, cannot be toggled
  assert.equal(rows[2].matchedEntityId, 'char-locked');
  assert.equal(rows[2].included, false);

  // Locked (even if empty): matched, unchecked, cannot be toggled
  assert.equal(rows[3].matchedEntityId, 'setting-locked-empty');
  assert.equal(rows[3].included, false);

  // Unmatched: unchecked
  assert.equal(rows[4].matchedEntityId, '');
  assert.equal(rows[4].included, false);
});

test('matchFilesToEntitiesAsync handles 1,600 files x 1,600 entities cleanly in non-blocking chunks', async () => {
  const largeEntities = Array.from({ length: 1600 }, (_, i) => ({
    id: `ent-${i}`,
    entity_type: i % 4 === 0 ? 'character' : i % 4 === 1 ? 'location' : i % 4 === 2 ? 'item' : 'setting',
    name: i % 4 === 3 ? `Chapter ${i} Setting` : `Entity ${i}`,
    first_chapter_number: (i % 120) + 1,
    image_url: null,
    metadata_json: {},
  }));

  const largeFiles = Array.from({ length: 1600 }, (_, i) => ({
    name:
      i % 4 === 3
        ? `setting_chapter_${i}_setting.png`
        : `${i % 4 === 0 ? 'character' : i % 4 === 1 ? 'location' : 'item'}_entity_${i}.png`,
    size: 1024,
    type: 'image/png',
    lastModified: i,
  }));

  const progressEvents = [];
  const rows = await matchFilesToEntitiesAsync(largeFiles, largeEntities, {
    chunkSize: 400,
    onProgress: (ev) => progressEvents.push(ev),
  });

  assert.equal(rows.length, 1600);
  assert.equal(progressEvents.length, 4);
  assert.equal(progressEvents[3].matched, 1600);
  assert.equal(progressEvents[3].total, 1600);
  assert.ok(rows.every((r, i) => r.matchedEntityId === `ent-${i}` && r.included === true));
});

test('runImageBatchQueue saves per-batch progress immediately, supports Cancel, and skips already-uploaded items on resume', async () => {
  const chunks = chunkArray([1, 2, 3, 4, 5], 2);
  assert.deepEqual(chunks, [[1, 2], [3, 4], [5]]);

  const dbEntities = new Map(
    Array.from({ length: 35 }, (_, i) => [
      `ent-${i}`,
      { id: `ent-${i}`, entity_type: 'character', name: `Char ${i}`, image_url: null, metadata_json: {} },
    ])
  );

  const queueRows = Array.from({ length: 35 }, (_, i) => ({
    key: `row-${i}`,
    matchedEntityId: `ent-${i}`,
    supported: true,
    included: true,
    forceOverwrite: false,
    status: 'pending',
  }));

  const abortController = new AbortController();
  const savedBatchSizes = [];
  const uploadedIds = [];

  // Run with batchSize=15 and cancel right after batch 2 (items 0..29 saved, 30..34 cancelled)
  const firstRun = await runImageBatchQueue({
    items: queueRows,
    batchSize: 15,
    yieldMs: 1,
    signal: abortController.signal,
    shouldSkip: (row) => shouldSkipBatchRow(row, dbEntities.get(row.matchedEntityId)),
    processItem: async (row) => {
      const updated = {
        ...dbEntities.get(row.matchedEntityId),
        image_url: `https://cdn.example.com/${row.matchedEntityId}.webp`,
      };
      dbEntities.set(row.matchedEntityId, updated);
      uploadedIds.push(row.matchedEntityId);
      return updated;
    },
    onBatchComplete: ({ results, batchIndex }) => {
      savedBatchSizes.push(results.filter((r) => r.status === 'uploaded').length);
      for (const r of results) {
        if (r.status === 'uploaded') r.item.status = 'uploaded';
      }
      if (batchIndex === 2) {
        abortController.abort();
      }
    },
  });

  assert.equal(firstRun.cancelled, true);
  assert.equal(firstRun.succeeded, 30);
  assert.deepEqual(savedBatchSizes, [15, 15]);
  assert.equal(uploadedIds.length, 30);

  // Resume using a fresh queue with the same files against updated dbEntities:
  // the 30 already-saved entities are skipped and only ent-30..ent-34 upload!
  const resumedUploaded = [];
  const resumeRows = Array.from({ length: 35 }, (_, i) => ({
    key: `resume-${i}`,
    matchedEntityId: `ent-${i}`,
    supported: true,
    included: true,
    forceOverwrite: false,
    status: 'pending',
  }));

  const secondRun = await runImageBatchQueue({
    items: resumeRows,
    batchSize: 15,
    yieldMs: 1,
    shouldSkip: (row) => shouldSkipBatchRow(row, dbEntities.get(row.matchedEntityId)),
    processItem: async (row) => {
      const updated = {
        ...dbEntities.get(row.matchedEntityId),
        image_url: `https://cdn.example.com/${row.matchedEntityId}.webp`,
      };
      dbEntities.set(row.matchedEntityId, updated);
      resumedUploaded.push(row.matchedEntityId);
      return updated;
    },
  });

  assert.equal(secondRun.cancelled, false);
  assert.equal(secondRun.skipped, 30);
  assert.equal(secondRun.succeeded, 5);
  assert.deepEqual(resumedUploaded, ['ent-30', 'ent-31', 'ent-32', 'ent-33', 'ent-34']);
});

test('runImageConcurrencyQueue enforces max concurrency 5, retries failed item once without aborting, and supports pause/resume', async () => {
  const rows = Array.from({ length: 16 }, (_, i) => ({
    key: `row-${i}`,
    matchedEntityId: `ent-${i}`,
    supported: true,
    included: true,
    forceOverwrite: false,
    status: i === 0 ? 'uploaded' : 'pending', // row-0 should be skipped as already_uploaded
  }));

  const dbEntities = new Map(
    rows.map((r) => [
      r.matchedEntityId,
      { id: r.matchedEntityId, entity_type: 'character', name: `Hero ${r.matchedEntityId}`, image_url: null, metadata_json: {} },
    ])
  );

  let inFlight = 0;
  let maxObservedConcurrency = 0;
  const attemptsByKey = new Map();
  let paused = false;
  const resumeWaiters = [];
  let sawPauseResume = false;
  const flushedChunks = [];

  const summary = await runImageConcurrencyQueue({
    items: rows,
    concurrency: 5,
    commitChunkSize: 4,
    yieldMs: 0,
    maxRetries: 1,
    retryDelayMs: 5,
    isPaused: () => paused,
    waitUntilResumed: () => {
      if (!paused) return Promise.resolve();
      return new Promise((resolve) => {
        resumeWaiters.push(resolve);
      });
    },
    shouldSkip: (row) => shouldSkipBatchRow(row, dbEntities.get(row.matchedEntityId)),
    processItem: async (row) => {
      inFlight += 1;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, inFlight);
      const count = (attemptsByKey.get(row.key) || 0) + 1;
      attemptsByKey.set(row.key, count);

      await new Promise((r) => setTimeout(r, 8));

      try {
        // row-2 fails once, then succeeds on automatic retry
        if (row.key === 'row-2' && count === 1) {
          throw new Error('Transient network error');
        }
        // row-3 fails twice -> logged as failed after 1 retry, queue keeps running
        if (row.key === 'row-3') {
          throw new Error('Persistent server error');
        }

        const updated = {
          ...dbEntities.get(row.matchedEntityId),
          image_url: `https://cdn.example.com/${row.matchedEntityId}.webp`,
        };
        dbEntities.set(row.matchedEntityId, updated);
        return updated;
      } finally {
        inFlight -= 1;
      }
    },
    onProgress: (prog) => {
      if (!sawPauseResume && prog.succeeded >= 5) {
        sawPauseResume = true;
        paused = true;
        setTimeout(() => {
          paused = false;
          while (resumeWaiters.length > 0) {
            resumeWaiters.shift()();
          }
        }, 25);
      }
    },
    onBatchComplete: ({ results }) => {
      flushedChunks.push(results.length);
    },
  });

  assert.equal(summary.cancelled, false);
  assert.equal(summary.skipped, 1); // row-0
  assert.equal(summary.failed, 1); // row-3 failed after retry
  assert.equal(summary.succeeded, 14); // rows 1,2,4..15
  assert.equal(summary.retries, 2); // row-2 retried once + row-3 retried once
  assert.equal(attemptsByKey.get('row-2'), 2);
  assert.equal(attemptsByKey.get('row-3'), 2);
  assert.ok(maxObservedConcurrency > 1 && maxObservedConcurrency <= 5, `maxObservedConcurrency=${maxObservedConcurrency}`);
  assert.equal(sawPauseResume, true);
  assert.equal(flushedChunks.reduce((a, b) => a + b, 0), 16);
});

