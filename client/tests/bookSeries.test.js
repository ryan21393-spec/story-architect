import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareBooksInSeries,
  extractExistingSeriesNames,
  formatSeriesOrderBadge,
  getBooksInSeries,
  groupLibraryBooks,
  normalizeSeriesKey,
  parseSeriesOrderInput,
} from '../src/utils/bookSeries.js';

const SAMPLE_BOOKS = [
  {
    id: 'dcc-2',
    title: "Carl's Doomsday Scenario",
    author: 'Matt Dinniman',
    series_name: 'dungeon crawler carl',
    series_order: 2,
    created_at: '2026-12-02T00:00:00Z',
    stats: {
      totalChapters: 20,
      completedChapters: 10,
      characterCount: 15,
      locationCount: 5,
      itemCount: 8,
      coverImageUrl: 'https://cdn.example.com/dcc2.webp',
    },
  },
  {
    id: 'standalone-1',
    title: 'Tuck Everlasting',
    author: 'Natalie Babbitt',
    series_name: null,
    series_order: null,
    created_at: '2026-12-03T00:00:00Z',
    stats: {
      totalChapters: 25,
      completedChapters: 25,
      characterCount: 8,
      locationCount: 4,
      itemCount: 2,
      coverImageUrl: 'https://cdn.example.com/tuck.webp',
    },
  },
  {
    id: 'dcc-1-5',
    title: 'Floor Two Interlude',
    author: 'Matt Dinniman',
    series_name: 'Dungeon Crawler Carl',
    series_order: 1.5,
    created_at: '2026-12-04T00:00:00Z',
    stats: {
      totalChapters: 4,
      completedChapters: 4,
      characterCount: 6,
      locationCount: 2,
      itemCount: 3,
      coverImageUrl: null,
    },
  },
  {
    id: 'dcc-1',
    title: 'Dungeon Crawler Carl',
    author: 'Matt Dinniman',
    series_name: 'Dungeon Crawler Carl',
    series_order: 1,
    created_at: '2026-12-01T00:00:00Z',
    stats: {
      totalChapters: 30,
      completedChapters: 15,
      characterCount: 22,
      locationCount: 7,
      itemCount: 12,
      coverImageUrl: 'https://cdn.example.com/dcc1.webp',
    },
  },
];

test('parseSeriesOrderInput, normalizeSeriesKey, and formatSeriesOrderBadge handle integers and decimals', () => {
  assert.equal(normalizeSeriesKey('  Dungeon Crawler Carl '), 'dungeon crawler carl');
  assert.equal(parseSeriesOrderInput(''), null);
  assert.equal(parseSeriesOrderInput(null), null);
  assert.equal(parseSeriesOrderInput('1'), 1);
  assert.equal(parseSeriesOrderInput('1.5'), 1.5);
  assert.ok(Number.isNaN(parseSeriesOrderInput('-2')));
  assert.ok(Number.isNaN(parseSeriesOrderInput('abc')));

  assert.equal(formatSeriesOrderBadge(1), 'Book 1');
  assert.equal(formatSeriesOrderBadge(1.5), 'Book 1.5');
  assert.equal(formatSeriesOrderBadge(null), '');
});

test('extractExistingSeriesNames deduplicates case-insensitively', () => {
  const names = extractExistingSeriesNames(SAMPLE_BOOKS);
  assert.equal(names.length, 1);
  assert.equal(names[0].toLowerCase(), 'dungeon crawler carl');
});

test('getBooksInSeries and compareBooksInSeries sort ascending by series_order including novellas', () => {
  const ordered = getBooksInSeries(
    [
      ...SAMPLE_BOOKS,
      {
        id: 'dcc-unnumbered',
        title: 'Side Companion',
        series_name: 'Dungeon Crawler Carl',
        series_order: null,
        created_at: '2026-12-05T00:00:00Z',
      },
    ],
    'DUNGEON CRAWLER CARL'
  );

  assert.deepEqual(
    ordered.map((b) => b.id),
    ['dcc-1', 'dcc-1-5', 'dcc-2', 'dcc-unnumbered']
  );
  assert.ok(compareBooksInSeries(ordered[0], ordered[1]) < 0);
});

test('groupLibraryBooks collapses case-insensitive series into stacks using Book 1 cover and respects groupBySeries toggle', () => {
  const grouped = groupLibraryBooks(SAMPLE_BOOKS, { groupBySeries: true });
  assert.equal(grouped.items.length, 2);

  const stack = grouped.items[0];
  assert.equal(stack.kind, 'series');
  assert.equal(stack.seriesName, 'Dungeon Crawler Carl');
  assert.equal(stack.bookCount, 3);
  assert.equal(stack.frontBook.id, 'dcc-1');
  assert.equal(stack.coverImageUrl, 'https://cdn.example.com/dcc1.webp');
  assert.deepEqual(
    stack.books.map((b) => b.id),
    ['dcc-1', 'dcc-1-5', 'dcc-2']
  );
  assert.equal(stack.stats.totalChapters, 54);
  assert.equal(stack.stats.completedChapters, 29);
  assert.equal(stack.stats.characterCount, 43);
  assert.equal(stack.stats.worldCount, 37);

  const standalone = grouped.items[1];
  assert.equal(standalone.kind, 'book');
  assert.equal(standalone.book.id, 'standalone-1');

  const flat = groupLibraryBooks(SAMPLE_BOOKS, { groupBySeries: false });
  assert.equal(flat.items.length, 4);
  assert.ok(flat.items.every((item) => item.kind === 'book'));
});
