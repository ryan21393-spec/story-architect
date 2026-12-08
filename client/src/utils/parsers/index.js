import { renumberChapters, splitTextIntoChapters } from '../chapterSplitter.js';

export const ACCEPTED_FILE_EXTENSIONS = '.pdf,.epub,.mobi,.azw3,.docx,.txt,.md';

export function inferTitleFromFilename(filename) {
  return String(filename || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

export async function parseUploadedFile(file, onProgress) {
  if (!file) {
    throw new Error('No file selected.');
  }

  const lower = file.name.toLowerCase();
  let parsed;

  if (lower.endsWith('.pdf')) {
    const { parsePdfFile } = await import('./parsePdf.js');
    parsed = await parsePdfFile(file, onProgress);
  } else if (lower.endsWith('.docx')) {
    const { parseDocxFile } = await import('./parseDocx.js');
    parsed = await parseDocxFile(file, onProgress);
  } else if (lower.endsWith('.epub')) {
    const { parseEpubFile } = await import('./parseEpub.js');
    parsed = await parseEpubFile(file, onProgress);
  } else if (lower.endsWith('.mobi') || lower.endsWith('.azw3')) {
    const { parseKindleFile } = await import('./parseMobi.js');
    parsed = await parseKindleFile(file, onProgress);
  } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    if (typeof onProgress === 'function') onProgress('Reading text file…');
    const text = await file.text();
    parsed = {
      title: '',
      author: '',
      chapters: splitTextIntoChapters(text),
    };
  } else {
    throw new Error(
      `Unsupported file format "${file.name}". Supported formats: .pdf, .epub, .mobi, .azw3 (DRM-free), .docx, or pasted text.`
    );
  }

  if (!parsed?.chapters || parsed.chapters.length === 0) {
    throw new Error(`No chapter content could be extracted from "${file.name}".`);
  }

  const inferredName = inferTitleFromFilename(file.name);
  const chapters = parsed.chapters.map((ch) => {
    if (parsed.chapters.length === 1 && ch.title === 'Chapter 1' && inferredName) {
      return { ...ch, title: inferredName };
    }
    return ch;
  });

  return {
    title: parsed.title || inferredName || 'Untitled Manuscript',
    author: parsed.author || '',
    chapters: renumberChapters(chapters),
  };
}

/**
 * Parses one or multiple chapter files in natural chapter order and combines
 * their sections cleanly for review or appending.
 */
export async function parseMultipleUploadedFiles(fileList, onProgress) {
  const orderedFiles = sortChapterFiles(Array.from(fileList || []).filter(Boolean));
  if (orderedFiles.length === 0) {
    throw new Error('No files selected.');
  }

  if (orderedFiles.length === 1) {
    return parseUploadedFile(orderedFiles[0], onProgress);
  }

  const combinedChapters = [];
  let bookTitle = '';
  let bookAuthor = '';

  for (let i = 0; i < orderedFiles.length; i += 1) {
    const file = orderedFiles[i];
    const prefix = `File ${i + 1}/${orderedFiles.length} (${file.name}): `;
    if (typeof onProgress === 'function') {
      onProgress(`${prefix}extracting…`);
    }

    const parsed = await parseUploadedFile(file, (msg) => {
      if (typeof onProgress === 'function') {
        onProgress(`${prefix}${msg}`);
      }
    });

    if (!bookAuthor && parsed.author) bookAuthor = parsed.author;
    if (!bookTitle && parsed.title && parsed.title !== inferTitleFromFilename(file.name)) {
      bookTitle = parsed.title;
    }

    for (const ch of parsed.chapters) {
      combinedChapters.push({
        title: ch.title || inferTitleFromFilename(file.name) || `Chapter ${combinedChapters.length + 1}`,
        raw_text: ch.raw_text,
      });
    }
  }

  return {
    title: bookTitle || 'Untitled Manuscript',
    author: bookAuthor,
    chapters: renumberChapters(combinedChapters),
  };
}
