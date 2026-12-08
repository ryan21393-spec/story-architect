import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { normalizeTextLineEndings, splitTextIntoChapters } from '../chapterSplitter.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Extracts text from a PDF client-side via pdfjs-dist and splits into chapters.
 */
export async function parsePdfFile(file, onProgress, options = {}) {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  let title = '';
  let author = '';
  try {
    const metadata = await pdf.getMetadata();
    title = String(metadata?.info?.Title || '').trim();
    author = String(metadata?.info?.Author || '').trim();
  } catch {
    // Metadata is optional
  }

  const pageTexts = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    if (typeof onProgress === 'function') {
      onProgress(`Reading PDF page ${pageNum} of ${pdf.numPages}…`);
    }
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Group items by vertical position to reconstruct natural line breaks
    const lines = [];
    let currentLine = [];
    let lastY = null;

    for (const item of textContent.items) {
      const str = item.str || '';
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
        currentLine = [];
      }
      if (str.trim()) {
        currentLine.push(str);
      }
      if (item.hasEOL) {
        lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
        currentLine = [];
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
    }

    const cleanedPage = lines.filter(Boolean).join('\n');
    if (cleanedPage) {
      pageTexts.push(cleanedPage);
    }
  }

  const fullText = normalizeTextLineEndings(pageTexts.join('\n\n'));
  if (!fullText.trim()) {
    throw new Error(
      'No selectable text was found in this PDF. Scanned image-only PDFs require OCR before import.'
    );
  }

  const chapters = options.singleChapterPerFile
    ? [{ id: `pdf-ch-${Date.now()}`, chapter_number: 1, title: '', raw_text: fullText }]
    : splitTextIntoChapters(fullText, {
        allowFallbackSplit: options.allowFallbackSplit !== false,
      });

  return {
    title,
    author,
    chapters,
  };
}
