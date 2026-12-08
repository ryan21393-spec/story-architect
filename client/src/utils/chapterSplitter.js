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
    `^((?:prologue|epilogue|afterword|foreword|interlude|overture)(?:\\s*[:\\-–—.]\\s*[^\\n]*)?)$`,
    'i'
  ),
  new RegExp(
    `^((?:part|book|act|canto|letter)\\s+(?:\\d+|${ROMAN_NUMERAL}|(?:${WORD_NUMBERS}))(?:\\s*[:\\-–—.]\\s*[^\\n]*)?)$`,
    'i'
  ),
  // Bare Roman numeral heading on its own line (e.g., "I.", "IV", "XII.") — requires length <= 8
  /^\s*([IVXLCDM]{1,7}\.?)\s*$/,
];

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
      // Bare Roman numeral must be isolated by blank lines or start/end to avoid false positives like "I"
      if (i === CHAPTER_HEADING_PATTERNS.length - 1) {
        if (trimmed === 'I' && prevLine.trim() !== '') return false;
        return prevLine.trim() === '' && nextLine.trim() === '';
      }
      return true;
    }
  }
  return false;
}

function cleanHeadingTitle(line) {
  return String(line || '')
    .trim()
    .replace(/^#{1,3}\s+/, '')
    .replace(/\s+/g, ' ');
}

function splitLongTextFallback(text, targetWords = 3000) {
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const totalWords = countWords(text);
  if (totalWords <= targetWords * 1.4 || paragraphs.length <= 2) {
    return [{ title: 'Chapter 1', raw_text: text }];
  }

  const sections = [];
  let bucket = [];
  let bucketWords = 0;

  for (const para of paragraphs) {
    const w = countWords(para);
    if (bucketWords > 0 && bucketWords + w > targetWords) {
      sections.push({
        title: `Chapter ${sections.length + 1}`,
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
      title: `Chapter ${sections.length + 1}`,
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
 * @returns {Array<{ id: string, chapter_number: number, title: string, raw_text: string }>}
 */
export function splitTextIntoChapters(rawText) {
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

    // Keep heading if it has meaningful body content (or is the very last heading with content)
    if (bodyLines.length >= 2 || countWords(bodyLines.join(' ')) >= 20) {
      filteredHeadings.push(startLine);
    }
  }

  if (filteredHeadings.length === 0) {
    return renumberChapters(splitLongTextFallback(normalized));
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
    return renumberChapters([{ title: 'Chapter 1', raw_text: normalized }]);
  }

  return renumberChapters(rawChapters);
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
