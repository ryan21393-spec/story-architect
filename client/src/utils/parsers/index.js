import { splitTextIntoChapters } from '../chapterSplitter.js';

export const ACCEPTED_FILE_EXTENSIONS = '.pdf,.epub,.mobi,.azw3,.docx,.txt,.md';

function inferTitleFromFilename(filename) {
  return String(filename || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    throw new Error('No chapter content could be extracted from this file.');
  }

  return {
    title: parsed.title || inferTitleFromFilename(file.name) || 'Untitled Manuscript',
    author: parsed.author || '',
    chapters: parsed.chapters,
  };
}
