import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  normalizeTextLineEndings,
  splitPdfPagesByBracketedNumberHeadings,
  splitPdfPagesByCenteredBoldHeadings,
  splitTextIntoChapters,
} from '../chapterSplitter.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function resolveFontFlags(page, styles, fontName) {
  let isBold = false;
  let isItalic = false;

  const styleInfo = styles?.[fontName];
  const styleFamily = String(styleInfo?.fontFamily || '');
  if (/bold|black|heavy|demi|semibold|extrabold/i.test(styleFamily)) {
    isBold = true;
  }
  if (/italic|oblique/i.test(styleFamily)) {
    isItalic = true;
  }

  try {
    if (page?.commonObjs?.has(fontName)) {
      const fontObj = page.commonObjs.get(fontName);
      const pdfFontName = String(fontObj?.name || fontObj?.loadedName || '');
      const cssWeight = Number(fontObj?.cssFontInfo?.fontWeight);
      if (
        fontObj?.bold === true ||
        (Number.isFinite(cssWeight) && cssWeight >= 600) ||
        /bold|black|heavy|demi|semibold|extrabold|medi(?:um)?|-bd\b/i.test(pdfFontName)
      ) {
        isBold = true;
      }
      if (
        fontObj?.italic === true ||
        Number(fontObj?.cssFontInfo?.italicAngle || 0) !== 0 ||
        /italic|oblique|-it\b/i.test(pdfFontName)
      ) {
        isItalic = true;
      }
    }
  } catch {
    // Font metadata lookup is best-effort
  }

  return { isBold, isItalic };
}

function finalizeReconstructedLine(spans, page, styles) {
  if (!spans || spans.length === 0) return null;

  const ordered = [...spans].sort((a, b) => a.x - b.x);
  const text = ordered
    .map((s) => s.str)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let totalChars = 0;
  let boldChars = 0;
  let italicChars = 0;
  let fontSizeWeighted = 0;
  const fontCharCounts = new Map();

  for (const s of ordered) {
    const len = s.str.trim().length || 1;
    const estWidth = s.width > 0 ? s.width : len * Math.max(6, s.fontSize || 12) * 0.48;
    minX = Math.min(minX, s.x);
    maxX = Math.max(maxX, s.x + Math.max(0, estWidth));
    totalChars += len;
    fontSizeWeighted += s.fontSize * len;

    if (s.fontName) {
      fontCharCounts.set(s.fontName, (fontCharCounts.get(s.fontName) || 0) + len);
      const flags = resolveFontFlags(page, styles, s.fontName);
      if (flags.isBold) boldChars += len;
      if (flags.isItalic) italicChars += len;
    }
  }

  let primaryFontName = '';
  let maxCount = -1;
  for (const [fname, count] of fontCharCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      primaryFontName = fname;
    }
  }

  return {
    text,
    minX: Number.isFinite(minX) ? minX : 0,
    maxX: Number.isFinite(maxX) ? maxX : 0,
    y: ordered[0].y,
    fontSize: totalChars > 0 ? fontSizeWeighted / totalChars : 12,
    isBold: totalChars > 0 && boldChars / totalChars >= 0.5,
    isItalic: totalChars > 0 && italicChars / totalChars >= 0.5,
    fontName: primaryFontName,
  };
}

/**
 * Extracts text (and optionally layout/font metadata) from a PDF client-side via pdfjs-dist
 * and splits into chapters.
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

  const needsBoldFontDetection = options.chapterDetectionMode === 'centered-bold-top';
  const collectStructuredPages = !options.singleChapterPerFile;
  const pageTexts = [];
  const structuredPages = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    if (typeof onProgress === 'function') {
      onProgress(`Reading PDF page ${pageNum} of ${pdf.numPages}…`);
    }
    const page = await pdf.getPage(pageNum);
    const viewport = collectStructuredPages ? page.getViewport({ scale: 1 }) : null;
    const textContent = await page.getTextContent();

    if (needsBoldFontDetection) {
      // Load font objects into page.commonObjs when any font on this page is not yet resolved
      const hasUnresolvedFont = (textContent.items || []).some(
        (it) => it?.fontName && !page.commonObjs.has(it.fontName)
      );
      if (hasUnresolvedFont) {
        await page.getOperatorList().catch(() => null);
      }
    }

    // Group items by vertical position to reconstruct natural line breaks
    const lines = [];
    let currentSpans = [];
    let lastY = null;

    for (const item of textContent.items || []) {
      const str = item.str || '';
      const tx = item.transform || [12, 0, 0, 12, 0, 0];
      const x = Number(tx[4]) || 0;
      const y = Number.isFinite(tx[5]) ? Math.round(tx[5]) : null;
      const fontSize = Math.hypot(tx[0] || 0, tx[1] || 0) || Number(item.height) || 12;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        const finalized = finalizeReconstructedLine(currentSpans, page, textContent.styles);
        if (finalized) lines.push(finalized);
        currentSpans = [];
      }

      if (str.trim()) {
        currentSpans.push({
          str,
          x,
          y: y ?? lastY ?? 0,
          width: Number(item.width) || 0,
          fontSize,
          fontName: item.fontName || '',
        });
      }

      if (item.hasEOL) {
        const finalized = finalizeReconstructedLine(currentSpans, page, textContent.styles);
        if (finalized) lines.push(finalized);
        currentSpans = [];
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }

    if (currentSpans.length > 0) {
      const finalized = finalizeReconstructedLine(currentSpans, page, textContent.styles);
      if (finalized) lines.push(finalized);
    }

    if (lines.length > 0) {
      // Ensure top-to-bottom visual reading order (higher y first) for layout detection
      const orderedLines = [...lines].sort((a, b) => (b.y ?? 0) - (a.y ?? 0));
      const textLines =
        options.chapterDetectionMode === 'centered-bold-top' ||
        options.chapterDetectionMode === 'centered-bracket-top'
          ? orderedLines
          : lines;

      pageTexts.push(textLines.map((l) => l.text).join('\n'));
      if (collectStructuredPages) {
        structuredPages.push({
          pageNumber: pageNum,
          pageWidth: viewport?.width || 612,
          pageHeight: viewport?.height || 792,
          lines: orderedLines,
        });
      }
    }
  }

  const fullText = normalizeTextLineEndings(pageTexts.join('\n\n'));
  if (!fullText.trim()) {
    throw new Error(
      'No selectable text was found in this PDF. Scanned image-only PDFs require OCR before import.'
    );
  }

  const startChapterNumber = Math.max(1, Number(options.startChapterNumber) || 1);

  let chapters;
  if (options.singleChapterPerFile) {
    chapters = [{ id: `pdf-ch-${Date.now()}`, chapter_number: 1, title: '', raw_text: fullText }];
  } else if (options.chapterDetectionMode === 'centered-bold-top') {
    chapters = splitPdfPagesByCenteredBoldHeadings(structuredPages, {
      allowFallbackSplit: options.allowFallbackSplit !== false,
      startChapterNumber,
    });
  } else if (options.chapterDetectionMode === 'centered-bracket-top') {
    chapters = splitPdfPagesByBracketedNumberHeadings(structuredPages, {
      allowFallbackSplit: options.allowFallbackSplit !== false,
      startChapterNumber,
    });
  } else {
    const hasExplicitStandardWordHeadings =
      /^\s*(?:#{1,3}\s+)?(?:chapter|ch\.?|prologue|epilogue)\b/im.test(fullText);
    const autoBracketed = !hasExplicitStandardWordHeadings
      ? splitPdfPagesByBracketedNumberHeadings(structuredPages, {
          allowFallbackSplit: false,
          minBracketedMatches: 2,
          startChapterNumber,
        })
      : null;

    chapters =
      autoBracketed && autoBracketed.length > 0
        ? autoBracketed
        : splitTextIntoChapters(fullText, {
            allowFallbackSplit: options.allowFallbackSplit !== false,
            startChapterNumber,
          });
  }

  return {
    title,
    author,
    chapters,
  };
}
