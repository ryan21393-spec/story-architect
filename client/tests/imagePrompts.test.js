import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STYLE_TAGS,
  buildBatchImagePromptsExport,
  buildFullImagePrompt,
  downloadBookImagePromptsJson,
  isEntityMissingImage,
} from '../src/utils/imagePrompts.js';

test('buildFullImagePrompt assembles name, description, visual prompt, and style tags', () => {
  const charPrompt = buildFullImagePrompt({
    entity: {
      id: 'ent-1',
      entity_type: 'character',
      name: 'Clara Vance',
      visual_prompt: 'Steadfast maritime keeper in dark wool coat beside brass lantern',
      metadata_json: {
        latestSynopsis: 'Guards the reef lighthouse through gale-force storms.',
        traits: ['Steady', 'Resourceful'],
      },
    },
  });

  assert.match(charPrompt, /Subject: Clara Vance\./);
  assert.match(charPrompt, /Guards the reef lighthouse/);
  assert.match(charPrompt, /Traits: Steady, Resourceful\./);
  assert.match(charPrompt, /Steadfast maritime keeper in dark wool coat/);
  assert.match(charPrompt, /generous headroom/);
  assert.ok(charPrompt.includes(STYLE_TAGS));

  const locPrompt = buildFullImagePrompt({
    name: 'Ashpoint Lighthouse',
    entityType: 'location',
    description: 'Ancient granite tower overlooking jagged shoals.',
    visualPrompt: 'Stormy coastal cliff at dusk',
  });
  assert.match(locPrompt, /Subject: Ashpoint Lighthouse\./);
  assert.match(locPrompt, /Ancient granite tower overlooking jagged shoals\./);
  assert.match(locPrompt, /Stormy coastal cliff at dusk/);
  assert.doesNotMatch(locPrompt, /bust or waist-up portrait/);
  assert.ok(locPrompt.includes(STYLE_TAGS));
});

test('buildBatchImagePromptsExport exports only missing-image entities by default and supports exporting all', () => {
  const entities = [
    {
      id: '1',
      entity_type: 'character',
      name: 'Clara Vance',
      image_url: null,
      visual_prompt: 'Keeper in wool coat',
      metadata_json: { latestSynopsis: 'Watches the sea.' },
    },
    {
      id: '2',
      entity_type: 'location',
      name: 'Ashpoint Tower',
      image_url: 'https://example.supabase.co/storage/v1/object/public/story-assets/ashpoint.webp',
      visual_prompt: 'Weathered granite lighthouse',
      metadata_json: { significance: 'Guides ships past reefs.' },
    },
    {
      id: '3',
      entity_type: 'item',
      name: 'Brass Chronometer',
      image_url: '   ',
      visual_prompt: 'Tarnished marine chronometer',
      metadata_json: { functionAndSignificance: 'Keeps signal intervals.' },
    },
    {
      id: '4',
      entity_type: 'setting',
      name: 'Chapter 1 Setting',
      visual_prompt: 'Rain-swept lantern room',
      metadata_json: { backdrop: 'Gale-swept Atlantic coast.' },
    },
  ];

  assert.equal(isEntityMissingImage(entities[0]), true);
  assert.equal(isEntityMissingImage(entities[1]), false);
  assert.equal(isEntityMissingImage(entities[2]), true);
  assert.equal(isEntityMissingImage(entities[3]), true);

  // Default: only entities missing an image (ids 1, 3, 4; excludes id 2)
  const missingOnly = buildBatchImagePromptsExport(entities);
  assert.deepEqual(
    missingOnly.map((row) => row.id),
    ['1', '3', '4']
  );
  for (const row of missingOnly) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'name', 'prompt', 'type']);
    assert.ok(row.prompt.includes(row.name));
    assert.ok(row.prompt.includes(STYLE_TAGS));
  }

  // Optional full-book export
  const allExported = buildBatchImagePromptsExport(entities, { onlyMissingImages: false });
  assert.equal(allExported.length, 4);
  assert.deepEqual(
    allExported.map((row) => row.id),
    ['1', '2', '3', '4']
  );

  const allCompletedResult = downloadBookImagePromptsJson({
    bookTitle: 'Ashpoint',
    entities: [entities[1]],
  });
  assert.equal(allCompletedResult.count, 0);
  assert.equal(allCompletedResult.skippedDownload, true);
  assert.equal(allCompletedResult.filename, 'ashpoint-missing-image-prompts.json');

  const fullResult = downloadBookImagePromptsJson({
    bookTitle: 'Ashpoint',
    entities,
    onlyMissingImages: false,
  });
  assert.equal(fullResult.count, 4);
  assert.equal(fullResult.skippedDownload, false);
  assert.equal(fullResult.filename, 'ashpoint-all-image-prompts.json');
});
