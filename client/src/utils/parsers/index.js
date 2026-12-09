import {
  rebalanceGenericChapterTitles,
  renumberChapters,
  splitTextIntoChapters,
} from '../chapterSplitter.js';

export const ACCEPTED_FILE_EXTENSIONS = '.pdf,.epub,.mobi,.azw3,.docx,.txt,.md';

export function inferTitleFromFilename(filename) {
  return String(filename || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats chapter-named files cleanly:
 * - "chapter1.pdf" -> "Chapter 1"
 * - "chapter_02.pdf" -> "Chapter 2"
 * - "ch03-the-island.pdf" -> "Chapter 3: The Island"
 * - "prologue.pdf" -> "Prologue"
 * - "epilogue.pdf" -> "Epilogue"
 */
export function formatChapterFilenameTitle(filename) {
  const raw = inferTitleFromFilename(filename);
  if (!raw) return '';

  if (/^(prologue|preface|foreword|epilogue|afterword|interlude|overture)$/i.test(raw)) {
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }

  const chMatch = raw.match(/^(?:chapter|ch\.?)\s*0*(\d+)(?:\s*[:\-–—.]?\s*(.+))?$/i);
  if (chMatch) {
    const num = Number.parseInt(chMatch[1], 10);
    const subtitle = chMatch[2] ? chMatch[2].trim() : '';
    return subtitle ? `Chapter ${num}: ${subtitle}` : `Chapter ${num}`;
  }

  // Bare number filename like "01.pdf" or "02 - Control.pdf"
  const numMatch = raw.match(/^0*(\d+)(?:\s*[:\-–—.]?\s*(.+))?$/);
  if (numMatch) {
    const num = Number.parseInt(numMatch[1], 10);
    const subtitle = numMatch[2] ? numMatch[2].trim() : '';
    return subtitle ? `Chapter ${num}: ${subtitle}` : `Chapter ${num}`;
  }

  return raw;
}

export function looksLikeSingleChapterFilename(filename) {
  const raw = inferTitleFromFilename(filename);
  return (
    /^(?:chapter|ch\.?)\s*\d+\b/i.test(raw) ||
    /^(?:prologue|preface|foreword|epilogue|afterword|interlude|overture)\b/i.test(raw) ||
    /^\d+(?:\b|\s)/.test(raw)
  );
}

function getFileSortRank(filename) {
  const base = inferTitleFromFilename(filename);
  if (/^(prologue|preface|foreword|introduction|opening)\b/i.test(base)) return 0;
  if (/^(epilogue|afterword)\b/i.test(base)) return 2;
  return 1;
}

/**
 * Sorts multiple uploaded chapter files naturally:
 * Prologue/Preface first -> numbered/named chapters in natural numeric order -> Epilogue last.
 */
export function sortChapterFiles(files) {
  return [...(files || [])].sort((a, b) => {
    const rankA = getFileSortRank(a?.name);
    const rankB = getFileSortRank(b?.name);
    if (rankA !== rankB) return rankA - rankB;
    return String(a?.name || '').localeCompare(String(b?.name || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

export async function parseUploadedFile(file, onProgress, options = {}) {
  if (!file) {
    throw new Error('No file selected.');
  }

  const singleChapterPerFile =
    options.singleChapterPerFile !== undefined
      ? Boolean(options.singleChapterPerFile)
      : false;
  const allowFallbackSplit =
    options.allowFallbackSplit !== undefined
      ? Boolean(options.allowFallbackSplit)
      : !looksLikeSingleChapterFilename(file.name);
  const chapterDetectionMode = options.chapterDetectionMode || 'standard';
  const startChapterNumber = Math.max(1, Number(options.startChapterNumber) || 1);

  const lower = file.name.toLowerCase();
  let parsed;

  const loadParserModule = async (loader) => {
    try {
      return await loader();
    } catch (err) {
      const msg = String(err?.message || '');
      if (/dynamically imported module|importing a module script|failed to fetch/i.test(msg)) {
        throw new Error(
          'A newer version of Story Architect was just deployed. Please refresh the page and try uploading again.'
        );
      }
      throw err;
    }
  };

  if (lower.endsWith('.pdf')) {
    const { parsePdfFile } = await loadParserModule(() => import('./parsePdf.js'));
    parsed = await parsePdfFile(file, onProgress, {
      singleChapterPerFile,
      allowFallbackSplit,
      chapterDetectionMode,
      startChapterNumber,
    });
  } else if (lower.endsWith('.docx')) {
    const { parseDocxFile } = await loadParserModule(() => import('./parseDocx.js'));
    parsed = await parseDocxFile(file, onProgress, {
      singleChapterPerFile,
      allowFallbackSplit,
      startChapterNumber,
    });
  } else if (lower.endsWith('.epub')) {
    const { parseEpubFile } = await loadParserModule(() => import('./parseEpub.js'));
    parsed = await parseEpubFile(file, onProgress);
  } else if (lower.endsWith('.mobi') || lower.endsWith('.azw3')) {
    const { parseKindleFile } = await loadParserModule(() => import('./parseMobi.js'));
    parsed = await parseKindleFile(file, onProgress);
  } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    if (typeof onProgress === 'function') onProgress('Reading text file…');
    const text = await file.text();
    parsed = {
      title: '',
      author: '',
      chapters: singleChapterPerFile
        ? [{ title: '', raw_text: text }]
        : splitTextIntoChapters(text, { allowFallbackSplit, startChapterNumber }),
    };
  } else {
    throw new Error(
      `Unsupported file format "${file.name}". Supported formats: .pdf, .epub, .mobi, .azw3 (DRM-free), .docx, or pasted text.`
    );
  }

  if (!parsed?.chapters || parsed.chapters.length === 0) {
    throw new Error(`No chapter content could be extracted from "${file.name}".`);
  }

  const formattedFileTitle = formatChapterFilenameTitle(file.name);
  const preferFormattedFileTitle =
    startChapterNumber === 1 || looksLikeSingleChapterFilename(file.name);
  let chapters = parsed.chapters.map((ch) => {
    const isGenericSingleTitle =
      !ch.title || ch.title === 'Chapter 1' || ch.title === `Chapter ${startChapterNumber}`;
    if (
      parsed.chapters.length === 1 &&
      isGenericSingleTitle &&
      formattedFileTitle &&
      preferFormattedFileTitle
    ) {
      return { ...ch, title: formattedFileTitle };
    }
    return ch;
  });

  if (!singleChapterPerFile) {
    chapters = rebalanceGenericChapterTitles(chapters, startChapterNumber);
  }

  return {
    title: parsed.title || formattedFileTitle || 'Untitled Manuscript',
    author: parsed.author || '',
    chapters: renumberChapters(chapters),
  };
}

/**
 * Parses one or multiple chapter files in natural chapter order and combines
 * their sections cleanly for review or appending.
 *
 * When multiple files are selected (e.g. chapter1.pdf .. chapter30.pdf),
 * each file is kept intact as a single chapter named after its formatted filename.
 */
export async function parseMultipleUploadedFiles(fileList, onProgress, options = {}) {
  const orderedFiles = sortChapterFiles(Array.from(fileList || []).filter(Boolean));
  if (orderedFiles.length === 0) {
    throw new Error('No files selected.');
  }

  if (orderedFiles.length === 1) {
    return parseUploadedFile(orderedFiles[0], onProgress, options);
  }

  const startChapterNumber = Math.max(1, Number(options.startChapterNumber) || 1);
  const combinedChapters = [];
  let bookTitle = '';
  let bookAuthor = '';

  for (let i = 0; i < orderedFiles.length; i += 1) {
    const file = orderedFiles[i];
    const prefix = `File ${i + 1}/${orderedFiles.length} (${file.name}): `;
    if (typeof onProgress === 'function') {
      onProgress(`${prefix}extracting…`);
    }

    const parsed = await parseUploadedFile(
      file,
      (msg) => {
        if (typeof onProgress === 'function') {
          onProgress(`${prefix}${msg}`);
        }
      },
      { singleChapterPerFile: true, allowFallbackSplit: false }
    );

    const formattedName = formatChapterFilenameTitle(file.name);
    if (!bookAuthor && parsed.author) bookAuthor = parsed.author;
    if (!bookTitle && parsed.title && parsed.title !== formattedName) {
      bookTitle = parsed.title;
    }

    for (const ch of parsed.chapters) {
      combinedChapters.push({
        title:
          formattedName ||
          ch.title ||
          `Chapter ${startChapterNumber + combinedChapters.length}`,
        raw_text: ch.raw_text,
      });
    }
  }

  return {
    title: bookTitle || 'Untitled Manuscript',
    author: bookAuthor,
    chapters: renumberChapters(rebalanceGenericChapterTitles(combinedChapters, startChapterNumber)),
  };
}
