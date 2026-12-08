import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChapterDisplayInfo,
  getNextLogicalChapterTitle,
  mergeChapters,
  splitChapterAtIndex,
  splitTextIntoChapters,
} from '../src/utils/chapterSplitter.js';
import {
  formatChapterFilenameTitle,
  sortChapterFiles,
} from '../src/utils/parsers/index.js';

test('formatChapterFilenameTitle normalizes chapter1.pdf, chapter_02.pdf, and prologue.pdf cleanly', () => {
  assert.equal(formatChapterFilenameTitle('chapter1.pdf'), 'Chapter 1');
  assert.equal(formatChapterFilenameTitle('chapter_02.pdf'), 'Chapter 2');
  assert.equal(formatChapterFilenameTitle('ch03-the-island.pdf'), 'Chapter 3: the island');
  assert.equal(formatChapterFilenameTitle('prologue.pdf'), 'Prologue');
  assert.equal(formatChapterFilenameTitle('epilogue.pdf'), 'Epilogue');
});

test('splitTextIntoChapters with allowFallbackSplit=false keeps long single chapter intact', () => {
  const longProse = Array.from(
    { length: 60 },
    () =>
      'This is a long chapter paragraph without an explicit heading line inside the body text. '.repeat(
        8
      )
  ).join('\n\n');

  const chapters = splitTextIntoChapters(longProse, { allowFallbackSplit: false });
  assert.equal(chapters.length, 1);
});

test('sortChapterFiles orders Prologue first, numeric chapters naturally, and Epilogue last', () => {
  const input = [
    { name: 'Chapter 10.pdf' },
    { name: 'Epilogue.pdf' },
    { name: 'Chapter 2.pdf' },
    { name: 'Prologue.pdf' },
    { name: 'Chapter 1.pdf' },
  ];
  const sorted = sortChapterFiles(input).map((f) => f.name);
  assert.deepEqual(sorted, [
    'Prologue.pdf',
    'Chapter 1.pdf',
    'Chapter 2.pdf',
    'Chapter 10.pdf',
    'Epilogue.pdf',
  ]);
});

test('getChapterDisplayInfo labels Prologue without calling it Chapter 1 and numbers following chapters from 1', () => {
  const chapters = [
    { id: 'p', chapter_number: 1, title: 'Prologue' },
    { id: 'c1', chapter_number: 2, title: 'The Arrival' },
    { id: 'c2', chapter_number: 3, title: 'Chapter 2: The Ball' },
  ];

  const prologueInfo = getChapterDisplayInfo(chapters[0], chapters);
  assert.equal(prologueInfo.isPrologue, true);
  assert.equal(prologueInfo.shortCode, 'PR');
  assert.equal(prologueInfo.badgeLabel, 'Prologue');
  assert.equal(prologueInfo.dropdownLabel, 'Prologue');

  const ch1Info = getChapterDisplayInfo(chapters[1], chapters);
  assert.equal(ch1Info.isPrologue, false);
  assert.equal(ch1Info.shortCode, '01');
  assert.equal(ch1Info.badgeLabel, 'Ch. 1');
  assert.equal(ch1Info.dropdownLabel, 'Ch. 1: The Arrival');

  const ch2Info = getChapterDisplayInfo(chapters[2], chapters);
  assert.equal(ch2Info.shortCode, '02');
  assert.equal(ch2Info.dropdownLabel, 'Chapter 2: The Ball');

  assert.equal(getNextLogicalChapterTitle([chapters[0]]), 'Chapter 1');
  assert.equal(getNextLogicalChapterTitle(chapters), 'Chapter 3');
});

test('splitTextIntoChapters detects numbered chapters, Roman numerals, and Prologue/Epilogue', () => {
  const manuscript = [
    'PROLOGUE',
    '',
    'Snow fell silently over the old abbey before the bells rang out across the valley floor.',
    'Everyone in the parish knew that winter would bring unwelcome travelers from the north.',
    '',
    'Chapter 1: The Stranger at the Gate',
    '',
    'At dawn a hooded rider knocked thrice upon the oak door and asked for shelter from the frost.',
    'Brother Anselm unlatched the iron bolt with trembling hands and held up his tallow lantern.',
    '',
    'CHAPTER II',
    'The Brass Key',
    '',
    'Inside the scriptorium lay a folio bound in dark leather with three broken crimson seals.',
    'The traveler placed a tarnished brass key beside the candle and whispered a forgotten name.',
    '',
    'Epilogue',
    '',
    'Years later the bell tower still echoed with the promise sworn on that frozen morning.',
    'No chronicler ever dared record the final page of the ledger.',
  ].join('\n');

  const chapters = splitTextIntoChapters(manuscript);
  assert.equal(chapters.length, 4);
  assert.equal(chapters[0].title, 'PROLOGUE');
  assert.equal(chapters[1].title, 'Chapter 1: The Stranger at the Gate');
  assert.equal(chapters[2].title, 'CHAPTER II: The Brass Key');
  assert.equal(chapters[3].title, 'Epilogue');
  assert.equal(chapters[0].chapter_number, 1);
  assert.equal(chapters[3].chapter_number, 4);
});

test('mergeChapters combines adjacent chapters and renumbers cleanly', () => {
  const initial = [
    { id: 'a', chapter_number: 1, title: 'Ch 1', raw_text: 'First part.' },
    { id: 'b', chapter_number: 2, title: 'Ch 2', raw_text: 'Second part.' },
    { id: 'c', chapter_number: 3, title: 'Ch 3', raw_text: 'Third part.' },
  ];

  const merged = mergeChapters(initial, 0, 1);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].raw_text, 'First part.\n\nSecond part.');
  assert.equal(merged[1].chapter_number, 2);
  assert.equal(merged[1].title, 'Ch 3');
});

test('splitChapterAtIndex divides one chapter cleanly into two sequential chapters', () => {
  const initial = [
    {
      id: 'a',
      chapter_number: 1,
      title: 'Chapter 1',
      raw_text: 'Part one ends here.\n\nPart two begins right here.',
    },
  ];

  const splitPoint = initial[0].raw_text.indexOf('Part two');
  const result = splitChapterAtIndex(initial, 0, splitPoint);
  assert.equal(result.length, 2);
  assert.equal(result[0].raw_text, 'Part one ends here.');
  assert.equal(result[1].raw_text, 'Part two begins right here.');
  assert.equal(result[1].chapter_number, 2);
});
