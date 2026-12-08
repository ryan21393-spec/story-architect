import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChapterAdditionalNames,
  formatAdditionalNamesForChapter,
  isTitleEntry,
} from '../src/utils/additionalNames.js';

test('isTitleEntry distinguishes formal titles/ranks from courtesy and milk names', () => {
  assert.equal(isTitleEntry({ name: 'Mengde', nameType: 'Courtesy Name (字)' }), false);
  assert.equal(isTitleEntry({ name: 'Aman', nameType: 'Milk / Baby Name (乳名)' }), false);
  assert.equal(isTitleEntry({ name: 'Xuande', nameType: 'Courtesy Name (字)', isTitleOrRank: false }), false);
  assert.equal(isTitleEntry({ name: 'Prime Minister', nameType: 'Title / Epithet' }), true);
  assert.equal(isTitleEntry({ name: 'Cavalry Commander', nameType: 'Title / Rank', isTitleOrRank: true }), true);
});

test('buildChapterAdditionalNames orders titles chronologically and tags Former/Current for the viewed chapter', () => {
  const baseAdditionalNames = [
    { name: 'Mengde', nameType: 'Courtesy Name (字)', isTitleOrRank: false, firstChapterNumber: 1 },
    { name: 'Cavalry Commander', nameType: 'Title / Rank', isTitleOrRank: true, firstChapterNumber: 1 },
    { name: 'Colonel of Elite Cavalry', nameType: 'Title / Rank', isTitleOrRank: true, firstChapterNumber: 3 },
    { name: 'General Who Guards the East', nameType: 'Title / Rank', isTitleOrRank: true, firstChapterNumber: 10 },
    { name: 'Prime Minister', nameType: 'Title / Rank', isTitleOrRank: true, firstChapterNumber: 20 },
  ];

  // Chapter 1: only Ch. 1 title visible and tagged Current
  const ch1 = buildChapterAdditionalNames({
    baseAdditionalNames,
    chapterAdditionalNames: [
      { name: 'Mengde', nameType: 'Courtesy Name (字)', isTitleOrRank: false },
      { name: 'Cavalry Commander', nameType: 'Title / Rank', isTitleOrRank: true, titleStatusInChapter: 'current' },
    ],
    viewChapterNumber: 1,
  });
  assert.deepEqual(
    ch1.map((x) => ({ name: x.name, status: x.titleStatus })),
    [
      { name: 'Mengde', status: null },
      { name: 'Cavalry Commander', status: 'current' },
    ]
  );

  // Chapter 3: Ch. 1 title becomes Former; Ch. 3 title is Current and listed last
  const ch3 = buildChapterAdditionalNames({
    baseAdditionalNames,
    chapterAdditionalNames: [
      { name: 'Colonel of Elite Cavalry', nameType: 'Title / Rank', isTitleOrRank: true, titleStatusInChapter: 'current' },
    ],
    viewChapterNumber: 3,
  });
  assert.deepEqual(
    ch3.map((x) => ({ name: x.name, status: x.titleStatus })),
    [
      { name: 'Mengde', status: null },
      { name: 'Cavalry Commander', status: 'former' },
      { name: 'Colonel of Elite Cavalry', status: 'current' },
    ]
  );

  // Chapter 20: all prior titles are Former in chronological order; Prime Minister is Current and listed last
  const ch20 = buildChapterAdditionalNames({
    baseAdditionalNames,
    chapterAdditionalNames: [],
    viewChapterNumber: 20,
  });
  assert.deepEqual(
    ch20.map((x) => ({ name: x.name, status: x.titleStatus })),
    [
      { name: 'Mengde', status: null },
      { name: 'Cavalry Commander', status: 'former' },
      { name: 'Colonel of Elite Cavalry', status: 'former' },
      { name: 'General Who Guards the East', status: 'former' },
      { name: 'Prime Minister', status: 'current' },
    ]
  );
});

test('formatAdditionalNamesForChapter respects point-in-time formerFromChapter without spoiling earlier chapters', () => {
  const entries = [
    {
      name: 'Commandant of Luoyang',
      nameType: 'Title / Rank',
      isTitleOrRank: true,
      firstChapterNumber: 1,
      formerFromChapter: 5,
    },
  ];

  // In Ch. 3 (before resignation in Ch. 5), the title is still Current
  const atCh3 = formatAdditionalNamesForChapter(entries, 3);
  assert.equal(atCh3[0].titleStatus, 'current');

  // In Ch. 5, the title becomes Former
  const atCh5 = formatAdditionalNamesForChapter(entries, 5);
  assert.equal(atCh5[0].titleStatus, 'former');
});

test('formatAdditionalNamesForChapter places same-chapter Former titles before Current title', () => {
  const entries = [
    {
      name: 'Duke of Wei',
      nameType: 'Title / Rank',
      isTitleOrRank: true,
      firstChapterNumber: 12,
      titleStatusInChapter: 'current',
      chronologicalOrder: 0,
    },
    {
      name: 'Chancellor of Han',
      nameType: 'Title / Rank',
      isTitleOrRank: true,
      firstChapterNumber: 12,
      titleStatusInChapter: 'former',
      chronologicalOrder: 1,
    },
  ];

  const result = formatAdditionalNamesForChapter(entries, 12);
  assert.deepEqual(
    result.map((r) => ({ name: r.name, status: r.titleStatus })),
    [
      { name: 'Chancellor of Han', status: 'former' },
      { name: 'Duke of Wei', status: 'current' },
    ]
  );
});
