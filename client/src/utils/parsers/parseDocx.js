import mammoth from 'mammoth/mammoth.browser.min.js';
import { htmlToCleanText } from './htmlToText.js';
import { countWords, renumberChapters, splitTextIntoChapters } from '../chapterSplitter.js';

/**
 * Extracts text and heading-based chapter boundaries from a .docx file via mammoth.
 */
export async function parseDocxFile(file, onProgress, options = {}) {
  if (typeof onProgress === 'function') {
    onProgress('Extracting Word document structure…');
  }

  const arrayBuffer = await file.arrayBuffer();
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer });

  if (!html || !html.trim()) {
    throw new Error('This Word document appears to be empty.');
  }

  if (options.singleChapterPerFile) {
    const plainText = htmlToCleanText(html);
    return {
      title: '',
      author: '',
      chapters: [{ title: '', raw_text: plainText }],
    };
  }

  // First try splitting by Word Heading 1 / Heading 2 elements if the document uses heading styles
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const children = Array.from(doc.body.children);
  const headingNodes = children.filter((el) => el.tagName === 'H1' || el.tagName === 'H2');

  if (headingNodes.length >= 2) {
    const sections = [];
    let currentTitle = 'Opening';
    let currentParts = [];

    for (const el of children) {
      if (el.tagName === 'H1' || el.tagName === 'H2') {
        const bodyText = currentParts.join('\n\n').trim();
        if (countWords(bodyText) >= 20) {
          sections.push({ title: currentTitle, raw_text: bodyText });
        }
        currentTitle = el.textContent.replace(/\s+/g, ' ').trim() || `Chapter ${sections.length + 1}`;
        currentParts = [];
      } else {
        const text = el.textContent.replace(/\s+/g, ' ').trim();
        if (text) currentParts.push(text);
      }
    }

    const tailText = currentParts.join('\n\n').trim();
    if (countWords(tailText) >= 10) {
      sections.push({ title: currentTitle, raw_text: tailText });
    }

    if (sections.length >= 2) {
      return {
        title: '',
        author: '',
        chapters: renumberChapters(sections),
      };
    }
  }

  const startChapterNumber = Math.max(1, Number(options.startChapterNumber) || 1);

  // Fallback to clean text + regex chapter boundary detection
  const plainText = htmlToCleanText(html);
  return {
    title: '',
    author: '',
    chapters: splitTextIntoChapters(plainText, {
      allowFallbackSplit: options.allowFallbackSplit !== false,
      startChapterNumber,
    }),
  };
}
