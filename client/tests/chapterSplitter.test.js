import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChapterDisplayInfo,
  getNextLogicalChapterNumber,
  getNextLogicalChapterTitle,
  mergeChapters,
  rebalanceGenericChapterTitles,
  renumberChapterTitlesFrom,
  splitChapterAtIndex,
  splitPdfPagesByBracketedNumberHeadings,
  splitPdfPagesByCenteredBoldHeadings,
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

test('splitPdfPagesByCenteredBoldHeadings splits on unnumbered bold centered top headings and ignores running headers/epigraphs', () => {
  const pageWidth = 612;
  const pageHeight = 792;
  const proseLine = (text, y) => ({
    text,
    minX: 72,
    maxX: 540,
    y,
    fontSize: 11,
    isBold: false,
    fontName: 'BodySerif',
  });
  const runningHeader = (text) => ({
    text,
    minX: 246,
    maxX: 366,
    y: 745,
    fontSize: 9,
    isBold: false,
    fontName: 'BodySerif',
  });
  const centeredBoldTop = (text, y = 685) => ({
    text,
    minX: 246,
    maxX: 366,
    y,
    fontSize: 14,
    isBold: true,
    fontName: 'DisplayBold',
  });

  const pages = [
    // TOC page should be skipped
    {
      pageNumber: 1,
      pageWidth,
      pageHeight,
      lines: [
        centeredBoldTop('Table of Contents', 700),
        { text: 'In the Mist', minX: 72, maxX: 160, y: 650, fontSize: 11, isBold: false },
        { text: 'The Island', minX: 72, maxX: 160, y: 630, fontSize: 11, isBold: false },
        { text: 'Control', minX: 72, maxX: 160, y: 610, fontSize: 11, isBold: false },
        { text: 'Version 4.4', minX: 72, maxX: 160, y: 590, fontSize: 11, isBold: false },
        { text: 'Tour', minX: 72, maxX: 160, y: 570, fontSize: 11, isBold: false },
      ],
    },
    // Chapter 1: Centered bold top title "In the Mist"
    {
      pageNumber: 2,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('JURASSIC PARK'),
        centeredBoldTop('In the Mist', 685),
        proseLine('The tropical rain drummed steadily upon the tin roof of the Bahia Anasco clinic.', 620),
        proseLine('Ed Regis paced the veranda while waiting for the helicopter to clear the ridge.', 600),
        { text: '1', minX: 300, maxX: 312, y: 45, fontSize: 9, isBold: false },
      ],
    },
    // Continuation page of "In the Mist": top centered non-bold italic quote must NOT split
    {
      pageNumber: 3,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('JURASSIC PARK'),
        {
          text: 'Chaos finds a way through every barrier.',
          minX: 180,
          maxX: 432,
          y: 685,
          fontSize: 11,
          isBold: false,
          isItalic: true,
          fontName: 'BodyItalic',
        },
        proseLine('Later that evening Dr. Roberta Carter examined the torn tissue samples under magnification.', 620),
        { text: '2', minX: 300, maxX: 312, y: 45, fontSize: 9, isBold: false },
      ],
    },
    // Chapter 2: Centered bold top title "Control"
    {
      pageNumber: 4,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('JURASSIC PARK'),
        centeredBoldTop('Control', 685),
        // Left-aligned bold subheading later on page must NOT start a separate chapter
        { text: 'Bunkers and Mainframes', minX: 72, maxX: 230, y: 640, fontSize: 12, isBold: true, fontName: 'DisplayBold' },
        proseLine('Inside the subterranean control room, rows of green monitors tracked motion sensors across Sector 4.', 600),
        { text: '3', minX: 300, maxX: 312, y: 45, fontSize: 9, isBold: false },
      ],
    },
    // Chapter 3: Centered bold top title "Version 4.4"
    {
      pageNumber: 5,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('JURASSIC PARK'),
        centeredBoldTop('Version 4.4', 685),
        proseLine('John Arnold leaned closer to the terminal as the automated animal census finished tallying.', 620),
        { text: '4', minX: 300, maxX: 312, y: 45, fontSize: 9, isBold: false },
      ],
    },
  ];

  const chapters = splitPdfPagesByCenteredBoldHeadings(pages);
  assert.deepEqual(
    chapters.map((c) => ({ num: c.chapter_number, title: c.title })),
    [
      { num: 1, title: 'In the Mist' },
      { num: 2, title: 'Control' },
      { num: 3, title: 'Version 4.4' },
    ]
  );
  assert.match(chapters[0].raw_text, /Bahia Anasco clinic/);
  assert.match(chapters[0].raw_text, /Dr\. Roberta Carter/);
  assert.ok(!chapters[0].raw_text.includes('JURASSIC PARK'));
  assert.match(chapters[1].raw_text, /Bunkers and Mainframes/);
  assert.match(chapters[2].raw_text, /automated animal census/);
});

test('splitPdfPagesByBracketedNumberHeadings detects centered [9], [10], [ 11 ] page-top chapter breaks and ignores running headers/system messages', () => {
  const pageWidth = 612;
  const pageHeight = 792;
  const proseLine = (text, y) => ({
    text,
    minX: 72,
    maxX: 540,
    y,
    fontSize: 11,
    isBold: false,
    fontName: 'BodySerif',
  });
  const runningHeader = (text) => ({
    text,
    minX: 230,
    maxX: 382,
    y: 748,
    fontSize: 9,
    isBold: false,
    fontName: 'BodySerif',
  });
  const bracketMarker = (text, y = 695) => ({
    text,
    minX: 294,
    maxX: 318,
    y,
    fontSize: 12,
    isBold: false,
    fontName: 'BodySerif',
  });

  const pages = [
    // Chapter 9
    {
      pageNumber: 1,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('DUNGEON CRAWLER CARL'),
        bracketMarker('[9]'),
        proseLine('We stepped off the glowing staircase onto the third floor of the dungeon.', 640),
        proseLine('[New Achievement! Floor Explorer!] Donut gasped as the notification chimed.', 620),
        { text: '112', minX: 300, maxX: 318, y: 42, fontSize: 9, isBold: false },
      ],
    },
    // Continuation of Chapter 9 with a centered system bracket lower down that is NOT a chapter number
    {
      pageNumber: 2,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('DUNGEON CRAWLER CARL'),
        proseLine('Mordecai adjusted his spectacles and pointed toward the iron archway ahead.', 660),
        { text: '[100 Gold]', minX: 270, maxX: 342, y: 500, fontSize: 11, isBold: false },
        proseLine('Carl checked the inventory menu before opening the heavy wooden door.', 460),
        { text: '113', minX: 300, maxX: 318, y: 42, fontSize: 9, isBold: false },
      ],
    },
    // Chapter 10
    {
      pageNumber: 3,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('DUNGEON CRAWLER CARL'),
        bracketMarker('[10]'),
        proseLine('The goblin shamans gathered around the simmering cauldron in the cavern.', 640),
        { text: '114', minX: 300, maxX: 318, y: 42, fontSize: 9, isBold: false },
      ],
    },
    // Chapter 11 with spaced brackets from pdfjs spans + bottom footnote [1]
    {
      pageNumber: 4,
      pageWidth,
      pageHeight,
      lines: [
        runningHeader('DUNGEON CRAWLER CARL'),
        bracketMarker('[ 11 ]'),
        proseLine('Across the flooded station, the countdown timer flickered crimson overhead.', 640),
        { text: '[1]', minX: 294, maxX: 318, y: 120, fontSize: 9, isBold: false },
        { text: '115', minX: 300, maxX: 318, y: 42, fontSize: 9, isBold: false },
      ],
    },
  ];

  const chapters = splitPdfPagesByBracketedNumberHeadings(pages);
  assert.deepEqual(
    chapters.map((c) => ({ num: c.chapter_number, title: c.title })),
    [
      { num: 1, title: 'Chapter 9' },
      { num: 2, title: 'Chapter 10' },
      { num: 3, title: 'Chapter 11' },
    ]
  );
  assert.match(chapters[0].raw_text, /third floor of the dungeon/);
  assert.match(chapters[0].raw_text, /Mordecai adjusted his spectacles/);
  assert.match(chapters[0].raw_text, /\[100 Gold\]/);
  assert.ok(!chapters[0].raw_text.includes('DUNGEON CRAWLER CARL'));
  assert.match(chapters[1].raw_text, /goblin shamans/);
  assert.match(chapters[2].raw_text, /countdown timer flickered/);

  // Auto-detection guard returns null when no bracketed headings are present
  const nonBracketPages = [
    {
      pageNumber: 1,
      pageWidth,
      pageHeight,
      lines: [
        proseLine('Just normal prose without bracketed chapter markers on this page.', 680),
      ],
    },
  ];
  assert.equal(
    splitPdfPagesByBracketedNumberHeadings(nonBracketPages, { minBracketedMatches: 2 }),
    null
  );
});

test('splitTextIntoChapters recognizes isolated [9] and [10] chapter markers in pasted text', () => {
  const manuscript = [
    '[9]',
    '',
    'Carl pulled the battered gauntlet onto his fist and stepped into the corridor.',
    'Wait [1] he thought as the door slammed behind them across the stone hall.',
    '',
    '[10]',
    '',
    'Princess Donut inspected her reflection in the polished shield with great dignity.',
    'She declared that the dungeon needed better lighting immediately.',
  ].join('\n');

  const chapters = splitTextIntoChapters(manuscript);
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].title, 'Chapter 9');
  assert.equal(chapters[1].title, 'Chapter 10');
  assert.match(chapters[0].raw_text, /Wait \[1\] he thought/);
});

test('splitPdfPagesByBracketedNumberHeadings ignores ornament subtitles like \\\\I1/// and avoids duplicate Chapter 16 splits', () => {
  const pageWidth = 612;
  const pageHeight = 792;
  const proseLine = (text, y) => ({
    text,
    minX: 72,
    maxX: 540,
    y,
    fontSize: 11,
    isBold: false,
    fontName: 'BodySerif',
  });
  const centeredLine = (text, y) => ({
    text,
    minX: 280,
    maxX: 332,
    y,
    fontSize: 12,
    isBold: false,
    fontName: 'BodySerif',
  });

  const pages = [
    {
      pageNumber: 87,
      pageWidth,
      pageHeight,
      lines: [
        centeredLine('[15]', 700),
        centeredLine('\\\\I1///', 680),
        proseLine('Carl checked his inventory while the floor shuddered around them.', 640),
      ],
    },
    {
      pageNumber: 92,
      pageWidth,
      pageHeight,
      lines: [
        centeredLine('[16]', 700),
        proseLine('Opening portion of Chapter 16 before the unexpected page break.', 650),
      ],
    },
    {
      pageNumber: 93,
      pageWidth,
      pageHeight,
      lines: [
        centeredLine('[16]', 700),
        proseLine('Remainder of Chapter 16 continuing onto the next page.', 650),
      ],
    },
    {
      pageNumber: 98,
      pageWidth,
      pageHeight,
      lines: [
        centeredLine('[17]', 700),
        proseLine('Chapter 17 begins cleanly right on schedule.', 650),
      ],
    },
  ];

  const chapters = splitPdfPagesByBracketedNumberHeadings(pages);
  assert.deepEqual(
    chapters.map((c) => c.title),
    ['Chapter 15', 'Chapter 16', 'Chapter 17']
  );
  assert.match(chapters[1].raw_text, /Opening portion of Chapter 16/);
  assert.match(chapters[1].raw_text, /Remainder of Chapter 16/);
});

test('splitTextIntoChapters, rebalanceGenericChapterTitles, and renumberChapterTitlesFrom continue numbering from startChapterNumber (e.g. Chapter 31)', () => {
  const longProse = Array.from(
    { length: 40 },
    (_, i) =>
      `Paragraph ${i + 1}: ` +
      'The armies marched across the river plain under crimson banners toward the fortress. '.repeat(
        10
      )
  ).join('\n\n');

  const fallbackChapters = splitTextIntoChapters(longProse, { startChapterNumber: 31 });
  assert.ok(fallbackChapters.length >= 2);
  assert.equal(fallbackChapters[0].title, 'Chapter 31');
  assert.equal(fallbackChapters[1].title, 'Chapter 32');

  const rebalanced = rebalanceGenericChapterTitles(
    [
      { title: 'Chapter 1', raw_text: 'a' },
      { title: 'Chapter 2', raw_text: 'b' },
      { title: 'Chapter 3', raw_text: 'c' },
    ],
    31
  );
  assert.deepEqual(
    rebalanced.map((c) => c.title),
    ['Chapter 31', 'Chapter 32', 'Chapter 33']
  );

  // Explicit subtitles or already-offset chapters should NOT be overwritten by rebalanceGenericChapterTitles
  const explicit = [
    { title: 'Chapter 1: Red Cliffs', raw_text: 'a' },
    { title: 'Chapter 2: The Fire Ships', raw_text: 'b' },
  ];
  assert.deepEqual(
    rebalanceGenericChapterTitles(explicit, 31).map((c) => c.title),
    ['Chapter 1: Red Cliffs', 'Chapter 2: The Fire Ships']
  );

  // Explicit user renumbering preserves subtitles and skips Prologue
  const manual = renumberChapterTitlesFrom(
    [
      { title: 'Prologue', raw_text: 'p' },
      { title: 'Chapter 1: Red Cliffs', raw_text: 'a' },
      { title: 'Chapter 2', raw_text: 'b' },
    ],
    31
  );
  assert.deepEqual(
    manual.map((c) => c.title),
    ['Prologue', 'Chapter 31: Red Cliffs', 'Chapter 32']
  );

  assert.equal(
    getNextLogicalChapterNumber([
      { title: 'Prologue' },
      ...Array.from({ length: 30 }, (_, i) => ({ title: `Chapter ${i + 1}` })),
    ]),
    31
  );
});

