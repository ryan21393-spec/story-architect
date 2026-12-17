import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractChapterNumberFromFilename,
  formatEntityDisplayLabel,
  isSupportedImageUploadFile,
  matchFilenameToEntity,
  matchFilesToEntities,
  normalizeMatchSlug,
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
