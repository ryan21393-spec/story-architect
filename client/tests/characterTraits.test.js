import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTraitEntries } from '../src/utils/characterTraits.js';

test('resolveTraitEntries resolves earliest chapter badge for both new and legacy analyzed chapters', () => {
  const chapters = [
    {
      id: 'ch-p',
      chapter_number: 1,
      title: 'Prologue',
      analysis_json: {
        characters: [
          {
            canonicalName: 'Winnie Foster',
            traitsAndCharacteristics: ['Restless', 'Curious'],
          },
        ],
      },
    },
    {
      id: 'ch-1',
      chapter_number: 2,
      title: 'Chapter 1: The Wood',
      analysis_json: {
        characters: [
          {
            canonicalName: 'Winnie Foster',
            traitsAndCharacteristics: ['Curious', 'Brave'],
          },
        ],
      },
    },
    {
      id: 'ch-5',
      chapter_number: 6,
      title: 'Chapter 5: The Spring',
      analysis_json: {
        characters: [
          {
            canonicalName: 'Winnie Foster',
            traitsAndCharacteristics: ['Loyal', 'Curious'],
            traitDetails: [
              { trait: 'Loyal', firstChapterNumber: 6 },
              { trait: 'Curious', firstChapterNumber: 1 },
            ],
          },
        ],
      },
    },
  ];

  const legacyEntity = {
    id: 'ent-winnie',
    name: 'Winnie Foster',
    first_chapter_number: 1,
    metadata_json: {
      traits: ['Restless', 'Curious', 'Brave', 'Loyal'],
    },
  };

  // Full-book character encyclopedia resolves earliest chapter per trait from chapter history
  const fullBookEntries = resolveTraitEntries({
    traits: legacyEntity.metadata_json.traits,
    entity: legacyEntity,
    canonicalName: 'Winnie Foster',
    chapters,
  });
  assert.deepEqual(
    fullBookEntries.map((e) => ({ trait: e.trait, label: e.chapterLabel })),
    [
      { trait: 'Restless', label: 'Prologue' },
      { trait: 'Curious', label: 'Prologue' },
      { trait: 'Brave', label: 'Ch. 1' },
      { trait: 'Loyal', label: 'Ch. 5' },
    ]
  );

  // Chapter 1 view scopes traits cleanly and still remembers Curious originated in Prologue
  const ch1Entries = resolveTraitEntries({
    traits: chapters[1].analysis_json.characters[0].traitsAndCharacteristics,
    entity: legacyEntity,
    canonicalName: 'Winnie Foster',
    chapters,
    maxChapterNumber: 2,
  });
  assert.deepEqual(
    ch1Entries.map((e) => ({ trait: e.trait, label: e.chapterLabel })),
    [
      { trait: 'Curious', label: 'Prologue' },
      { trait: 'Brave', label: 'Ch. 1' },
    ]
  );
});
