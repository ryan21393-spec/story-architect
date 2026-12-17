export function normalizeSeriesKey(seriesName) {
  return String(seriesName || '').trim().toLowerCase();
}

export function parseSeriesOrderInput(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return Number.NaN;
  return num;
}

export function formatSeriesOrderBadge(seriesOrder) {
  if (seriesOrder === null || seriesOrder === undefined || seriesOrder === '') return '';
  const num = Number(seriesOrder);
  if (!Number.isFinite(num)) return '';
  return `Book ${num}`;
}

export function extractExistingSeriesNames(books = []) {
  const seen = new Map();
  for (const book of books || []) {
    const clean = String(book?.series_name || '').trim();
    if (!clean) continue;
    const key = normalizeSeriesKey(clean);
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function compareBooksInSeries(a, b) {
  const rawA = a?.series_order;
  const rawB = b?.series_order;
  const numA =
    rawA === null || rawA === undefined || rawA === '' ? Number.POSITIVE_INFINITY : Number(rawA);
  const numB =
    rawB === null || rawB === undefined || rawB === '' ? Number.POSITIVE_INFINITY : Number(rawB);

  const validA = Number.isFinite(numA) ? numA : Number.POSITIVE_INFINITY;
  const validB = Number.isFinite(numB) ? numB : Number.POSITIVE_INFINITY;

  if (validA !== validB) return validA - validB;

  const createdA = String(a?.created_at || '');
  const createdB = String(b?.created_at || '');
  if (createdA !== createdB) return createdA.localeCompare(createdB);

  return String(a?.title || '').localeCompare(String(b?.title || ''));
}

export function getBooksInSeries(books = [], seriesKeyOrName) {
  const targetKey = normalizeSeriesKey(seriesKeyOrName);
  if (!targetKey) return [];
  return (books || [])
    .filter((book) => normalizeSeriesKey(book?.series_name) === targetKey)
    .sort(compareBooksInSeries);
}

export function groupLibraryBooks(books = [], { groupBySeries = true } = {}) {
  const list = Array.isArray(books) ? books : [];
  const seriesNames = extractExistingSeriesNames(list);

  if (!groupBySeries) {
    return {
      seriesNames,
      items: list.map((book) => ({
        kind: 'book',
        key: String(book.id),
        book,
      })),
    };
  }

  const seriesBuckets = new Map();
  const orderedEntries = [];

  for (const book of list) {
    const seriesKey = normalizeSeriesKey(book?.series_name);
    if (!seriesKey) {
      orderedEntries.push({
        kind: 'book',
        key: String(book.id),
        book,
      });
      continue;
    }

    let bucket = seriesBuckets.get(seriesKey);
    if (!bucket) {
      bucket = {
        kind: 'series',
        key: `series::${seriesKey}`,
        seriesKey,
        seriesName: String(book.series_name).trim(),
        books: [],
      };
      seriesBuckets.set(seriesKey, bucket);
      orderedEntries.push(bucket);
    }
    bucket.books.push(book);
  }

  const items = orderedEntries.map((entry) => {
    if (entry.kind !== 'series') return entry;

    const sortedBooks = [...entry.books].sort(compareBooksInSeries);
    const frontBook = sortedBooks[0];
    const displaySeriesName = String(frontBook?.series_name || entry.seriesName).trim();
    const coverImageUrl =
      frontBook?.stats?.coverImageUrl ||
      sortedBooks.find((b) => b?.stats?.coverImageUrl)?.stats?.coverImageUrl ||
      null;

    const authors = Array.from(
      new Set(
        sortedBooks
          .map((b) => String(b?.author || '').trim())
          .filter(Boolean)
      )
    );

    let totalChapters = 0;
    let completedChapters = 0;
    let characterCount = 0;
    let worldCount = 0;

    for (const b of sortedBooks) {
      totalChapters += Number(b?.stats?.totalChapters) || 0;
      completedChapters += Number(b?.stats?.completedChapters) || 0;
      characterCount += Number(b?.stats?.characterCount) || 0;
      worldCount += (Number(b?.stats?.locationCount) || 0) + (Number(b?.stats?.itemCount) || 0);
    }

    const progressPct =
      totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

    return {
      kind: 'series',
      key: entry.key,
      seriesKey: entry.seriesKey,
      seriesName: displaySeriesName,
      books: sortedBooks,
      bookCount: sortedBooks.length,
      frontBook,
      coverImageUrl,
      authorsLabel: authors.length > 0 ? authors.join(', ') : 'Unknown Author',
      stats: {
        totalChapters,
        completedChapters,
        characterCount,
        worldCount,
        progressPct,
      },
    };
  });

  return { items, seriesNames };
}
