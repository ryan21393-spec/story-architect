import ePub from 'epubjs';
import { extractFirstHeadingFromHtml, htmlToCleanText } from './htmlToText.js';
import { countWords, renumberChapters, splitTextIntoChapters } from '../chapterSplitter.js';

function flattenToc(items = [], map = new Map()) {
  for (const item of items) {
    if (item?.href) {
      const normalizedHref = item.href.split('#')[0].replace(/^\.\//, '');
      if (!map.has(normalizedHref) && item.label) {
        map.set(normalizedHref, item.label.replace(/\s+/g, ' ').trim());
      }
    }
    if (Array.isArray(item?.subitems) && item.subitems.length > 0) {
      flattenToc(item.subitems, map);
    }
  }
  return map;
}

/**
 * Extracts metadata, TOC titles, and chapter text from an .epub file client-side via epubjs.
 */
export async function parseEpubFile(file, onProgress) {
  if (typeof onProgress === 'function') {
    onProgress('Opening EPUB archive…');
  }

  const arrayBuffer = await file.arrayBuffer();
  const book = ePub(arrayBuffer);

  try {
    await book.ready;

    const metadata = await book.loaded.metadata.catch(() => ({}));
    const navigation = await book.loaded.navigation.catch(() => ({ toc: [] }));
    const tocMap = flattenToc(navigation?.toc || []);

    const spineItems = book.spine?.spineItems || [];
    const extracted = [];

    for (let i = 0; i < spineItems.length; i += 1) {
      const item = spineItems[i];
      if (typeof onProgress === 'function') {
        onProgress(`Reading EPUB section ${i + 1} of ${spineItems.length}…`);
      }

      try {
        const loaded = await item.load(book.load.bind(book));
        let html = '';
        if (typeof loaded === 'string') {
          html = loaded;
        } else if (loaded?.body) {
          html = loaded.body.innerHTML;
        } else if (loaded?.documentElement) {
          html = loaded.documentElement.innerHTML;
        } else if (loaded?.innerHTML) {
          html = loaded.innerHTML;
        }

        const text = htmlToCleanText(html);
        if (countWords(text) >= 15) {
          const cleanHref = String(item.href || '').split('#')[0].replace(/^\.\//, '');
          const tocLabel =
            tocMap.get(cleanHref) ||
            tocMap.get(cleanHref.split('/').pop() || '') ||
            extractFirstHeadingFromHtml(html);

          extracted.push({
            title: tocLabel || `Chapter ${extracted.length + 1}`,
            raw_text: text,
          });
        }
      } catch {
        // Skip unreadable non-text spine entries (cover/svg pages)
      } finally {
        try {
          item.unload();
        } catch {
          // Ignore unload errors
        }
      }
    }

    const title = String(metadata?.title || '').trim();
    const author = String(metadata?.creator || '').trim();

    if (extracted.length === 0) {
      throw new Error('No readable text sections were found in this EPUB file.');
    }

    // If the entire EPUB was packed into a single giant HTML file, run text-level chapter splitting
    if (extracted.length === 1) {
      const split = splitTextIntoChapters(extracted[0].raw_text);
      if (split.length === 1 && split[0].title === 'Chapter 1' && extracted[0].title) {
        split[0].title = extracted[0].title;
      }
      return {
        title,
        author,
        chapters: split,
      };
    }

    return {
      title,
      author,
      chapters: renumberChapters(extracted),
    };
  } finally {
    try {
      book.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}
