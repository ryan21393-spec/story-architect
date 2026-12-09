const WORD_NUMBERS =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';

const ROMAN_NUMERAL = '[IVXLCDM]{1,8}';

const CHAPTER_HEADING_PATTERNS = [
  // Markdown headings like "# Chapter 1: Foo" or "## Prologue"
  /^#{1,3}\s+((?:chapter|ch\.?|part|book|act|section|prologue|epilogue|interlude|preface|introduction)\b[^\n]*)$/i,
  // Explicit "Chapter 1", "CHAPTER IV — The Storm", "Chapter One: Arrival"
  new RegExp(
    `^((?:chapter|ch\\.?)\\s+(?:\\d+|${ROMAN_NUMERAL}|(?:${WORD_NUMBERS})(?:[-\\s](?:${WORD_NUMBERS}))?)(?:\\s*[:\\-–—.]\\s*[^\\n]*)?)$`,
    'i'
  ),
  // Standalone structural labels: Prologue, Epilogue, Part I, Book Two, Act III, Interlude
  new RegExp(
    `^((?:prologue|epilogue|afterword|foreword|preface|introduction|interlude|overture)(?:\\s*[:\\-–—.]\\s*[^\\n]*)?\\.?)$`,
    'i'
  ),
  new RegExp(
    `^((?:part|book|act|canto|letter)\\s+(?:\\d+|${ROMAN_NUMERAL}|(?:${WORD_NUMBERS}))(?:\\s*[:\\-–—.]\\s*[^\\n]*)?)$`,
    'i'
  ),
  // Standalone bracketed chapter number on its own line (e.g., "[9]")
  /^\s*\[\s*\d{1,4}\s*\]\s*$/,
  // Bare Roman numeral heading on its own line (e.g., "I.", "IV", "XII.") — requires length <= 8
  /^\s*([IVXLCDM]{1,7}\.?)\s*$/,
];

const PROLOGUE_TITLE_RE = /^(prologue|opening\s*\/\s*prologue|preface|foreword|overture)\b/i;
const EPILOGUE_TITLE_RE = /^(epilogue|afterword)\b/i;
const INTERLUDE_TITLE_RE = /^(interlude)\b/i;
const STRUCTURAL_PREFIX_RE =
  /^(chapter|ch\.?|prologue|opening\s*\/\s*prologue|preface|foreword|introduction|epilogue|afterword|part|book|act|interlude|overture)\b/i;

export function isPrologueTitle(title) {
  return PROLOGUE_TITLE_RE.test(String(title || '').trim());
}

export function isEpilogueTitle(title) {
  return EPILOGUE_TITLE_RE.test(String(title || '').trim());
}

export function isSpecialSectionTitle(title) {
  const t = String(title || '').trim();
  return PROLOGUE_TITLE_RE.test(t) || EPILOGUE_TITLE_RE.test(t) || INTERLUDE_TITLE_RE.test(t);
}

/**
 * Computes literary display labels for a chapter/section so a Prologue is never
 * mislabeled as "Chapter 1", and subsequent chapters count logically from Chapter 1.
 */
export function getChapterDisplayInfo(chapter, allChapters = []) {
  const title = String(chapter?.title || '').trim();
  const seqNum = Number(chapter?.chapter_number) || 1;
  const total = allChapters.length || seqNum;

  if (isPrologueTitle(title)) {
    return {
      isSpecial: true,
      isPrologue: true,
      shortCode: 'PR',
      badgeLabel: 'Prologue',
      dropdownLabel: title || 'Prologue',
      eyebrowLabel: `${title || 'Prologue'} · Section ${seqNum} of ${total}`,
    };
  }

  if (isEpilogueTitle(title)) {
    return {
      isSpecial: true,
      isPrologue: false,
      shortCode: 'EP',
      badgeLabel: 'Epilogue',
      dropdownLabel: title || 'Epilogue',
      eyebrowLabel: `${title || 'Epilogue'} · Section ${seqNum} of ${total}`,
    };
  }

  if (INTERLUDE_TITLE_RE.test(title)) {
    return {
      isSpecial: true,
      isPrologue: false,
      shortCode: 'IN',
      badgeLabel: 'Interlude',
      dropdownLabel: title || 'Interlude',
      eyebrowLabel: `${title || 'Interlude'} · Section ${seqNum} of ${total}`,
    };
  }

  // Count how many special (Prologue/Interlude) sections precede this chapter
  const priorSpecialCount = allChapters.filter(
    (c) => Number(c.chapter_number) < seqNum && isSpecialSectionTitle(c.title)
  ).length;
  const logicalNum = Math.max(1, seqNum - priorSpecialCount);

  const hasPrefix = STRUCTURAL_PREFIX_RE.test(title);
  return {
    isSpecial: false,
    isPrologue: false,
    logicalNumber: logicalNum,
    shortCode: String(logicalNum).padStart(2, '0'),
    badgeLabel: `Ch. ${logicalNum}`,
    dropdownLabel: hasPrefix ? title : `Ch. ${logicalNum}: ${title}`,
    eyebrowLabel: `Chapter ${logicalNum} of ${Math.max(1, total - allChapters.filter((c) => isSpecialSectionTitle(c.title)).length)}`,
  };
}

export function getNextLogicalChapterNumber(existingChapters = []) {
  const numberedCount = existingChapters.filter((c) => !isSpecialSectionTitle(c.title)).length;
  return numberedCount + 1;
}

export function getNextLogicalChapterTitle(existingChapters = []) {
  return `Chapter ${getNextLogicalChapterNumber(existingChapters)}`;
}

export function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function normalizeTextLineEndings(rawText) {
  return String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

export function isLikelyChapterHeading(line, prevLine = '', nextLine = '') {
  const trimmed = String(line || '').trim();
  if (!trimmed || trimmed.length > 110) return false;

  // Reject lines that look like ordinary sentence prose ending with a comma/semicolon
  if (/[,;]$/.test(trimmed)) return false;

  for (let i = 0; i < CHAPTER_HEADING_PATTERNS.length; i += 1) {
    const pattern = CHAPTER_HEADING_PATTERNS[i];
    if (pattern.test(trimmed)) {
      // Bare Roman numeral or bracketed [N] must be isolated by blank lines or start/end
      if (i >= CHAPTER_HEADING_PATTERNS.length - 2) {
        if (trimmed === 'I' && prevLine.trim() !== '') return false;
        return prevLine.trim() === '' && nextLine.trim() === '';
      }
      return true;
    }
  }
  return false;
}

function cleanHeadingTitle(line) {
  const cleaned = String(line || '')
    .trim()
    .replace(/^#{1,3}\s+/, '')
    .replace(/\s+/g, ' ');
  const bracketMatch = cleaned.match(/^\[\s*(\d{1,4})\s*\]$/);
  if (bracketMatch) {
    return `Chapter ${Number.parseInt(bracketMatch[1], 10)}`;
  }
  return cleaned;
}

function splitLongTextFallback(text, targetWords = 3000, startChapterNumber = 1) {
  const baseNum = Math.max(1, Number(startChapterNumber) || 1);
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const totalWords = countWords(text);
  if (totalWords <= targetWords * 1.4 || paragraphs.length <= 2) {
    return [{ title: `Chapter ${baseNum}`, raw_text: text }];
  }

  const sections = [];
  let bucket = [];
  let bucketWords = 0;

  for (const para of paragraphs) {
    const w = countWords(para);
    if (bucketWords > 0 && bucketWords + w > targetWords) {
      sections.push({
        title: `Chapter ${baseNum + sections.length}`,
        raw_text: bucket.join('\n\n').trim(),
      });
      bucket = [para];
      bucketWords = w;
    } else {
      bucket.push(para);
      bucketWords += w;
    }
  }

  if (bucket.length > 0) {
    sections.push({
      title: `Chapter ${baseNum + sections.length}`,
      raw_text: bucket.join('\n\n').trim(),
    });
  }

  return sections;
}

/**
 * Automatically detects chapter boundaries from raw story text.
 * Falls back gracefully to a single chapter or balanced sections when no headings exist.
 *
 * @param {string} rawText
 * @param {{ allowFallbackSplit?: boolean, startChapterNumber?: number }} [options]
 * @returns {Array<{ id: string, chapter_number: number, title: string, raw_text: string }>}
 */
export function splitTextIntoChapters(
  rawText,
  { allowFallbackSplit = true, startChapterNumber = 1 } = {}
) {
  const baseNum = Math.max(1, Number(startChapterNumber) || 1);
  const normalized = normalizeTextLineEndings(rawText);
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const headingIndices = [];

  for (let i = 0; i < lines.length; i += 1) {
    const prev = i > 0 ? lines[i - 1] : '';
    const next = i < lines.length - 1 ? lines[i + 1] : '';
    if (isLikelyChapterHeading(lines[i], prev, next)) {
      headingIndices.push(i);
    }
  }

  // Filter out table-of-contents clusters (headings separated by <= 2 non-empty lines)
  const filteredHeadings = [];
  for (let idx = 0; idx < headingIndices.length; idx += 1) {
    const startLine = headingIndices[idx];
    const endLine = idx + 1 < headingIndices.length ? headingIndices[idx + 1] : lines.length;
    const bodyLines = lines
      .slice(startLine + 1, endLine)
      .filter((l) => l.trim().length > 0);

    // Keep heading if it has meaningful body content (or is the only heading in the text)
    if (
      headingIndices.length === 1 ||
      bodyLines.length >= 2 ||
      countWords(bodyLines.join(' ')) >= 20
    ) {
      filteredHeadings.push(startLine);
    }
  }

  if (filteredHeadings.length === 0) {
    return renumberChapters(
      allowFallbackSplit
        ? splitLongTextFallback(normalized, 3000, baseNum)
        : [{ title: `Chapter ${baseNum}`, raw_text: normalized }]
    );
  }

  const rawChapters = [];

  // Preserve significant opening prose before the first chapter heading if present
  const preambleText = lines.slice(0, filteredHeadings[0]).join('\n').trim();
  if (countWords(preambleText) >= 80) {
    rawChapters.push({
      title: 'Opening / Prologue',
      raw_text: preambleText,
    });
  }

  for (let i = 0; i < filteredHeadings.length; i += 1) {
    const startIdx = filteredHeadings[i];
    const endIdx = i + 1 < filteredHeadings.length ? filteredHeadings[i + 1] : lines.length;

    let title = cleanHeadingTitle(lines[startIdx]);
    let bodyStart = startIdx + 1;

    // Check if the immediate next non-empty line is a short subtitle (e.g. "CHAPTER 1\nThe Boy Who Lived")
    let lookahead = bodyStart;
    while (lookahead < endIdx && lines[lookahead].trim() === '') {
      lookahead += 1;
    }
    if (
      lookahead < endIdx &&
      !title.includes(':') &&
      !title.includes('—') &&
      lines[lookahead].trim().length > 0 &&
      lines[lookahead].trim().length <= 70 &&
      !/[.!?]$/.test(lines[lookahead].trim()) &&
      lookahead + 1 < endIdx &&
      lines[lookahead + 1].trim() === ''
    ) {
      title = `${title}: ${lines[lookahead].trim()}`;
      bodyStart = lookahead + 1;
    }

    const bodyText = lines.slice(bodyStart, endIdx).join('\n').trim();
    if (bodyText.length > 0) {
      rawChapters.push({ title, raw_text: bodyText });
    }
  }

  if (rawChapters.length === 0) {
    return renumberChapters([{ title: `Chapter ${baseNum}`, raw_text: normalized }]);
  }

  return renumberChapters(rawChapters);
}

/**
 * Offsets generic sequential placeholder titles ("Chapter 1", "Chapter 2", ...)
 * when appending chapters to an existing book starting at `startChapterNumber`.
 */
export function rebalanceGenericChapterTitles(chapters = [], startChapterNumber = 1) {
  const baseNum = Math.max(1, Number(startChapterNumber) || 1);
  if (baseNum <= 1 || !Array.isArray(chapters) || chapters.length === 0) {
    return chapters;
  }

  const allGenericFromOne = chapters.every((ch, idx) => {
    const match = String(ch?.title || '').trim().match(/^chapter\s+0*(\d+)$/i);
    return Boolean(match) && Number.parseInt(match[1], 10) === idx + 1;
  });

  if (!allGenericFromOne) {
    return chapters;
  }

  return chapters.map((ch, idx) => ({
    ...ch,
    title: `Chapter ${baseNum + idx}`,
  }));
}

/**
 * Explicitly renumbers non-special chapter titles sequentially starting from
 * `startChapterNumber`, preserving any existing subtitle after `:`.
 */
export function renumberChapterTitlesFrom(chapters = [], startChapterNumber = 1) {
  const baseNum = Math.max(1, Number(startChapterNumber) || 1);
  let offset = 0;

  return (chapters || []).map((ch) => {
    const rawTitle = String(ch?.title || '').trim();
    if (isSpecialSectionTitle(rawTitle)) {
      return ch;
    }

    const nextNum = baseNum + offset;
    offset += 1;

    const prefixed = rawTitle.match(
      /^(?:chapter|ch\.?)\s+(?:\d+|[IVXLCDM]{1,8})(?:\s*[:\-–—.]\s*(.+))?$/i
    );
    if (prefixed) {
      const subtitle = prefixed[1] ? prefixed[1].trim() : '';
      return {
        ...ch,
        title: subtitle ? `Chapter ${nextNum}: ${subtitle}` : `Chapter ${nextNum}`,
      };
    }

    return {
      ...ch,
      title: `Chapter ${nextNum}`,
    };
  });
}

export function renumberChapters(chapters) {
  return chapters.map((ch, index) => ({
    id: ch.id || `draft-ch-${index + 1}-${Math.random().toString(36).slice(2, 7)}`,
    chapter_number: index + 1,
    title: String(ch.title || `Chapter ${index + 1}`).trim() || `Chapter ${index + 1}`,
    raw_text: String(ch.raw_text || '').trim(),
  }));
}

export function mergeChapters(chapters, firstIndex, secondIndex) {
  const low = Math.min(firstIndex, secondIndex);
  const high = Math.max(firstIndex, secondIndex);
  if (low < 0 || high >= chapters.length || high !== low + 1) {
    return chapters;
  }

  const merged = {
    ...chapters[low],
    raw_text: `${chapters[low].raw_text}\n\n${chapters[high].raw_text}`.trim(),
  };

  const next = [...chapters.slice(0, low), merged, ...chapters.slice(high + 1)];
  return renumberChapters(next);
}

export function splitChapterAtIndex(chapters, chapterIndex, splitCharIndex) {
  if (chapterIndex < 0 || chapterIndex >= chapters.length) return chapters;
  const target = chapters[chapterIndex];
  const text = target.raw_text || '';
  if (splitCharIndex <= 0 || splitCharIndex >= text.length) return chapters;

  const partA = text.slice(0, splitCharIndex).trim();
  const partB = text.slice(splitCharIndex).trim();
  if (!partA || !partB) return chapters;

  const first = {
    ...target,
    raw_text: partA,
  };
  const second = {
    id: `draft-ch-split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `${target.title} (Part 2)`,
    raw_text: partB,
  };

  const next = [
    ...chapters.slice(0, chapterIndex),
    first,
    second,
    ...chapters.slice(chapterIndex + 1),
  ];
  return renumberChapters(next);
}

function normalizeHeaderFooterKey(text) {
  return String(text || '')
    .trim()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function isBarePageNumberLine(text) {
  const t = String(text || '').trim();
  return /^(?:page\s+)?(?:\d{1,4}|[ivxlcdm]{1,6})$/i.test(t);
}

function isBracketedChapterMarkerLine(text) {
  const t = String(text || '').trim();
  return (
    /^\[\s*\d{1,4}\s*\]$/.test(t) ||
    /^\[\s*(?:prologue|epilogue|afterword|interlude|preface|foreword)\s*\]$/i.test(t)
  );
}

function computeMedian(numbers, fallback = 12) {
  const valid = (numbers || []).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (valid.length === 0) return fallback;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

function stripAndMeasurePdfPages(pages = []) {
  const validPages = (pages || []).filter((p) => Array.isArray(p?.lines) && p.lines.length > 0);
  if (validPages.length === 0) {
    return {
      cleanedPages: [],
      bodyFontSize: 11,
      defaultLeft: 72,
      defaultRight: 540,
      bodyFontName: '',
    };
  }

  // 1. Detect repeated running headers/footers across pages (e.g., book title / author / page numbers)
  const topBottomCounts = new Map();
  for (const page of validPages) {
    const seenOnPage = new Set();
    const candidates = [
      ...page.lines.slice(0, 2),
      ...page.lines.slice(-2),
    ];
    for (const line of candidates) {
      const key = normalizeHeaderFooterKey(line?.text);
      if (!key || seenOnPage.has(key)) continue;
      if (isSpecialSectionTitle(line?.text) || isBracketedChapterMarkerLine(line?.text)) continue;
      seenOnPage.add(key);
      topBottomCounts.set(key, (topBottomCounts.get(key) || 0) + 1);
    }
  }

  const repeatedThreshold = Math.max(3, Math.floor(validPages.length * 0.2));
  const repeatedRunningKeys = new Set();
  for (const [key, count] of topBottomCounts.entries()) {
    if (count >= repeatedThreshold) {
      repeatedRunningKeys.add(key);
    }
  }

  const cleanedPages = validPages
    .map((page) => {
      const trimmedLines = [...page.lines];
      // Strip running header/page number from top (at most 2 lines), never stripping [N] markers
      for (let k = 0; k < 2 && trimmedLines.length > 0; k += 1) {
        const top = trimmedLines[0];
        if (isBracketedChapterMarkerLine(top.text) || isSpecialSectionTitle(top.text)) break;
        const topKey = normalizeHeaderFooterKey(top.text);
        if (isBarePageNumberLine(top.text) || repeatedRunningKeys.has(topKey)) {
          trimmedLines.shift();
        } else {
          break;
        }
      }
      // Strip running footer/page number from bottom (at most 2 lines)
      for (let k = 0; k < 2 && trimmedLines.length > 0; k += 1) {
        const bottom = trimmedLines[trimmedLines.length - 1];
        if (isBracketedChapterMarkerLine(bottom.text)) break;
        const bottomKey = normalizeHeaderFooterKey(bottom.text);
        if (isBarePageNumberLine(bottom.text) || repeatedRunningKeys.has(bottomKey)) {
          trimmedLines.pop();
        } else {
          break;
        }
      }
      return {
        ...page,
        lines: trimmedLines,
      };
    })
    .filter((p) => p.lines.length > 0);

  // 2. Compute dominant prose font metrics and typical prose column bounds across the book
  const proseFontSizes = [];
  const proseLefts = [];
  const proseRights = [];
  const fontCharCounts = new Map();

  for (const page of cleanedPages) {
    for (const line of page.lines) {
      const len = String(line.text || '').trim().length;
      if (line.fontName) {
        fontCharCounts.set(line.fontName, (fontCharCounts.get(line.fontName) || 0) + len);
      }
      if (len >= 40) {
        if (line.fontSize > 0) proseFontSizes.push(line.fontSize);
        if (Number.isFinite(line.minX)) proseLefts.push(line.minX);
        if (Number.isFinite(line.maxX)) proseRights.push(line.maxX);
      }
    }
  }

  const bodyFontSize = computeMedian(proseFontSizes, 11);
  const defaultLeft = computeMedian(proseLefts, 72);
  const defaultRight = computeMedian(proseRights, 540);
  let bodyFontName = '';
  let maxFontChars = -1;
  for (const [fname, count] of fontCharCounts.entries()) {
    if (count > maxFontChars) {
      maxFontChars = count;
      bodyFontName = fname;
    }
  }

  return {
    cleanedPages,
    bodyFontSize,
    defaultLeft,
    defaultRight,
    bodyFontName,
  };
}

function getPageColumnBounds(page, defaultLeft, defaultRight) {
  const pageProseLines = page.lines.filter((l) => String(l.text || '').trim().length >= 40);
  const pageLeft =
    pageProseLines.length > 0
      ? Math.min(...pageProseLines.map((l) => l.minX).filter(Number.isFinite))
      : defaultLeft;
  const pageRight =
    pageProseLines.length > 0
      ? Math.max(...pageProseLines.map((l) => l.maxX).filter(Number.isFinite))
      : defaultRight;
  return { pageProseLines, pageLeft, pageRight };
}

function isLineHorizontallyCentered(line, page, pageLeft, pageRight, defaultLeft, defaultRight) {
  const pageWidth = page.pageWidth || 612;
  const colLeft = Number.isFinite(pageLeft) ? pageLeft : defaultLeft;
  const colRight = Number.isFinite(pageRight) ? pageRight : defaultRight;
  const colWidth = Math.max(200, colRight - colLeft);
  const colCenterX = (colLeft + colRight) / 2;
  const pageCenterX = pageWidth / 2;

  const minX = Number(line?.minX);
  const maxX = Number(line?.maxX);
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX) {
    return false;
  }
  const lineWidth = maxX - minX;
  const lineCenterX = (minX + maxX) / 2;

  if (lineWidth > Math.max(colWidth * 0.8, pageWidth * 0.7)) {
    return false;
  }

  const distToCenter = Math.min(
    Math.abs(lineCenterX - pageCenterX),
    Math.abs(lineCenterX - colCenterX)
  );
  const centerTolerance = Math.max(24, pageWidth * 0.095);
  if (distToCenter > centerTolerance) {
    return false;
  }

  // Reject left-aligned lines that happen to end near page center without left indentation
  const leftIndentFromBody = minX - colLeft;
  const rightSpaceFromBody = colRight - maxX;
  return (
    leftIndentFromBody >= Math.max(18, colWidth * 0.06) ||
    Math.abs(leftIndentFromBody - rightSpaceFromBody) <= Math.max(24, pageWidth * 0.07)
  );
}

/**
 * Splits structured PDF pages into chapters when chapter titles appear centered
 * and bold at the top of pages without explicit "Chapter N" numbering (e.g. Jurassic Park).
 *
 * @param {Array<{
 *   pageNumber: number,
 *   pageWidth: number,
 *   pageHeight: number,
 *   lines: Array<{
 *     text: string,
 *     minX: number,
 *     maxX: number,
 *     y: number,
 *     fontSize: number,
 *     isBold: boolean,
 *     isItalic?: boolean,
 *     fontName?: string,
 *   }>
 * }>} pages
 * @param {{ allowFallbackSplit?: boolean, startChapterNumber?: number }} [options]
 */
export function splitPdfPagesByCenteredBoldHeadings(
  pages = [],
  { allowFallbackSplit = true, startChapterNumber = 1 } = {}
) {
  const {
    cleanedPages,
    bodyFontSize,
    defaultLeft,
    defaultRight,
    bodyFontName,
  } = stripAndMeasurePdfPages(pages);
  if (cleanedPages.length === 0) return [];

  const isCenteredBoldHeadingCandidate = (line, page, pageLeft, pageRight) => {
    const text = cleanHeadingTitle(line?.text);
    if (!text || text.length < 2 || text.length > 100) return false;
    if (/[,;]$/.test(text)) return false;
    if (/^[*•—–\-_=~]+$/.test(text)) return false;
    if (/^(?:table of contents|contents)$/i.test(text)) return false;

    const words = text.split(/\s+/);
    if (/[.!?]$/.test(text) && words.length >= 6) return false;

    const pageHeight = page.pageHeight || 792;
    // Must sit in the upper portion of the page (PDF y=0 is bottom of page)
    if (Number.isFinite(line.y) && pageHeight > 0 && line.y < pageHeight * 0.5) {
      return false;
    }

    if (!isLineHorizontallyCentered(line, page, pageLeft, pageRight, defaultLeft, defaultRight)) {
      return false;
    }

    // Bold or clearly heavier/larger non-italic display heading
    const hasBoldSignal = Boolean(line.isBold);
    const hasLargerDisplayFont =
      !line.isItalic && Number(line.fontSize) >= bodyFontSize * 1.12;
    const hasDistinctHeadingFont =
      !line.isItalic &&
      Boolean(bodyFontName) &&
      Boolean(line.fontName) &&
      line.fontName !== bodyFontName &&
      Number(line.fontSize) >= bodyFontSize * 0.98 &&
      !/^[a-z]/.test(text);

    return hasBoldSignal || hasLargerDisplayFont || hasDistinctHeadingFont;
  };

  // Scan top of each page for centered bold headings
  const sections = [];
  let currentSection = null;
  let preambleLines = [];

  for (const page of cleanedPages) {
    const { pageProseLines, pageLeft, pageRight } = getPageColumnBounds(
      page,
      defaultLeft,
      defaultRight
    );

    // Skip Table of Contents pages (many short lines with virtually no prose)
    const isTocPage =
      /^(?:table of contents|contents)$/i.test(cleanHeadingTitle(page.lines[0]?.text)) ||
      (page.lines.length >= 6 && pageProseLines.length === 0 && page.lines.every((l) => l.text.length < 75));
    if (isTocPage) {
      continue;
    }

    const firstLine = page.lines[0];
    const secondLine = page.lines[1];

    if (firstLine && isCenteredBoldHeadingCandidate(firstLine, page, pageLeft, pageRight)) {
      let headingTitle = cleanHeadingTitle(firstLine.text);
      let bodyStartIdx = 1;

      // Combine 2-line centered bold headings (e.g., "FIRST ITERATION" / "In the Mist")
      if (
        secondLine &&
        isCenteredBoldHeadingCandidate(secondLine, page, pageLeft, pageRight) &&
        (!Number.isFinite(firstLine.y) ||
          !Number.isFinite(secondLine.y) ||
          Math.abs(firstLine.y - secondLine.y) <= Math.max(28, bodyFontSize * 2.8))
      ) {
        const subTitle = cleanHeadingTitle(secondLine.text);
        if (subTitle && subTitle.toLowerCase() !== headingTitle.toLowerCase()) {
          headingTitle = `${headingTitle}: ${subTitle}`;
          bodyStartIdx = 2;
        }
      }

      if (currentSection) {
        sections.push(currentSection);
      } else if (countWords(preambleLines.join('\n')) >= 80) {
        sections.push({
          title: 'Opening / Prologue',
          bodyLines: preambleLines,
        });
      }

      currentSection = {
        title: headingTitle,
        bodyLines: page.lines.slice(bodyStartIdx).map((l) => l.text),
      };
    } else if (currentSection) {
      currentSection.bodyLines.push(...page.lines.map((l) => l.text));
    } else {
      preambleLines.push(...page.lines.map((l) => l.text));
    }
  }

  if (currentSection) {
    sections.push(currentSection);
  }

  const nonEmptyChapters = sections
    .map((sec) => ({
      title: sec.title,
      raw_text: normalizeTextLineEndings(sec.bodyLines.join('\n')),
    }))
    .filter((ch) => ch.raw_text.length > 0);

  if (nonEmptyChapters.length === 0) {
    const fallbackText = normalizeTextLineEndings(
      cleanedPages.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n\n')
    );
    return splitTextIntoChapters(fallbackText, { allowFallbackSplit, startChapterNumber });
  }

  return renumberChapters(nonEmptyChapters);
}

/**
 * Splits structured PDF pages into chapters when chapter numbers appear centered
 * at the top of pages inside square brackets after a page break (e.g., "[9]").
 *
 * @param {Array<{
 *   pageNumber: number,
 *   pageWidth: number,
 *   pageHeight: number,
 *   lines: Array<{
 *     text: string,
 *     minX: number,
 *     maxX: number,
 *     y: number,
 *     fontSize: number,
 *     isBold?: boolean,
 *     isItalic?: boolean,
 *   }>
 * }>} pages
 * @param {{ allowFallbackSplit?: boolean, minBracketedMatches?: number, startChapterNumber?: number }} [options]
 */
export function splitPdfPagesByBracketedNumberHeadings(
  pages = [],
  { allowFallbackSplit = true, minBracketedMatches = 0, startChapterNumber = 1 } = {}
) {
  const { cleanedPages, bodyFontSize, defaultLeft, defaultRight } = stripAndMeasurePdfPages(pages);
  if (cleanedPages.length === 0) {
    return minBracketedMatches > 0 ? null : [];
  }

  const isLikelySubtitleText = (text) => {
    const trimmed = String(text || '').trim();
    if (!trimmed || trimmed.length > 70) return false;
    if (/^\[/.test(trimmed) || /[,;.!?]$/.test(trimmed)) return false;
    if (/^[a-z"“'‘]/.test(trimmed)) return false;
    if (/[\\/|*_~`]{2,}/.test(trimmed)) return false;
    const nonSpace = trimmed.replace(/\s+/g, '');
    if (!nonSpace) return false;
    const letters = (nonSpace.match(/\p{L}/gu) || []).length;
    const hasWord = /\p{L}{2,}/u.test(trimmed);
    return hasWord && letters / nonSpace.length >= 0.5;
  };

  const parseTopBracketMarker = (line, page, pageLeft, pageRight) => {
    const raw = String(line?.text || '').trim().replace(/\s+/g, ' ');
    if (!raw || raw.length > 50) return null;

    const pageHeight = page.pageHeight || 792;
    if (Number.isFinite(line?.y) && pageHeight > 0 && line.y < pageHeight * 0.45) {
      return null;
    }

    if (!isLineHorizontallyCentered(line, page, pageLeft, pageRight, defaultLeft, defaultRight)) {
      return null;
    }

    const numMatch = raw.match(/^\[\s*(\d{1,4})\s*\]$/);
    if (numMatch) {
      const chapterNum = Number.parseInt(numMatch[1], 10);
      return {
        title: `Chapter ${chapterNum}`,
        chapterNum,
        isBracketed: true,
      };
    }

    const bracketSpecialMatch = raw.match(
      /^\[\s*(prologue|epilogue|afterword|interlude|preface|foreword)\s*\]$/i
    );
    if (bracketSpecialMatch) {
      const word = bracketSpecialMatch[1];
      return {
        title: word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
        chapterNum: null,
        isBracketed: true,
      };
    }

    if (isSpecialSectionTitle(raw)) {
      return {
        title: raw,
        chapterNum: null,
        isBracketed: false,
      };
    }

    return null;
  };

  const sections = [];
  let currentSection = null;
  let preambleLines = [];
  let matchedBracketCount = 0;

  for (const page of cleanedPages) {
    const { pageProseLines, pageLeft, pageRight } = getPageColumnBounds(
      page,
      defaultLeft,
      defaultRight
    );
    const pageHeight = page.pageHeight || 792;

    const firstLine = page.lines[0];
    const secondLine = page.lines[1];

    let headingIdx = -1;
    let marker = firstLine ? parseTopBracketMarker(firstLine, page, pageLeft, pageRight) : null;
    if (marker) {
      headingIdx = 0;
    } else if (
      firstLine &&
      secondLine &&
      String(firstLine.text || '').trim().length <= 60 &&
      !/[.!?]$/.test(String(firstLine.text || '').trim()) &&
      (!Number.isFinite(firstLine.y) || firstLine.y >= pageHeight * 0.72)
    ) {
      // Allow a single unstripped running header line above [9] on small PDFs
      const secondMarker = parseTopBracketMarker(secondLine, page, pageLeft, pageRight);
      if (secondMarker) {
        marker = secondMarker;
        headingIdx = 1;
      }
    }

    // Skip Table of Contents pages unless this page explicitly starts with a bracketed marker
    const isTocPage =
      !marker &&
      (/^(?:table of contents|contents)$/i.test(cleanHeadingTitle(firstLine?.text)) ||
        (page.lines.length >= 6 &&
          pageProseLines.length === 0 &&
          page.lines.every((l) => l.text.length < 75)));
    if (isTocPage) {
      continue;
    }

    if (marker) {
      if (marker.isBracketed) matchedBracketCount += 1;

      // Avoid splitting a chapter into duplicates if [N] repeats on a continuation page
      if (
        currentSection &&
        marker.chapterNum !== null &&
        currentSection.chapterNum === marker.chapterNum
      ) {
        currentSection.bodyLines.push(...page.lines.slice(headingIdx + 1).map((l) => l.text));
        continue;
      }

      let headingTitle = marker.title;
      let bodyStartIdx = headingIdx + 1;

      // Optional centered subtitle immediately below [9] (must be actual words, not ornaments like \\I1///)
      const subtitleLine = page.lines[bodyStartIdx];
      if (subtitleLine) {
        const subText = cleanHeadingTitle(subtitleLine.text);
        if (
          isLikelySubtitleText(subText) &&
          (!Number.isFinite(page.lines[headingIdx]?.y) ||
            !Number.isFinite(subtitleLine.y) ||
            Math.abs(page.lines[headingIdx].y - subtitleLine.y) <= Math.max(36, bodyFontSize * 3.2)) &&
          isLineHorizontallyCentered(
            subtitleLine,
            page,
            pageLeft,
            pageRight,
            defaultLeft,
            defaultRight
          )
        ) {
          headingTitle = `${headingTitle}: ${subText}`;
          bodyStartIdx += 1;
        }
      }

      if (currentSection) {
        sections.push(currentSection);
      } else if (countWords(preambleLines.join('\n')) >= 80) {
        sections.push({
          title: 'Opening / Prologue',
          chapterNum: null,
          bodyLines: preambleLines,
        });
      }

      currentSection = {
        title: headingTitle,
        chapterNum: marker.chapterNum,
        bodyLines: page.lines.slice(bodyStartIdx).map((l) => l.text),
      };
    } else if (currentSection) {
      currentSection.bodyLines.push(...page.lines.map((l) => l.text));
    } else {
      preambleLines.push(...page.lines.map((l) => l.text));
    }
  }

  if (currentSection) {
    sections.push(currentSection);
  }

  if (minBracketedMatches > 0 && matchedBracketCount < minBracketedMatches) {
    return null;
  }

  const nonEmptyChapters = sections
    .map((sec) => ({
      title: sec.title,
      raw_text: normalizeTextLineEndings(sec.bodyLines.join('\n')),
    }))
    .filter((ch) => ch.raw_text.length > 0);

  if (nonEmptyChapters.length === 0) {
    if (minBracketedMatches > 0) return null;
    const fallbackText = normalizeTextLineEndings(
      cleanedPages.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n\n')
    );
    return splitTextIntoChapters(fallbackText, { allowFallbackSplit, startChapterNumber });
  }

  return renumberChapters(nonEmptyChapters);
}
