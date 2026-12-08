import { initKf8File, initMobiFile } from '@lingo-reader/mobi-parser';
import { extractFirstHeadingFromHtml, htmlToCleanText } from './htmlToText.js';
import { countWords, renumberChapters, splitTextIntoChapters } from '../chapterSplitter.js';

function flattenMobiToc(tocItems = [], resolver, byChapterId = new Map()) {
  for (const item of tocItems) {
    if (item?.href && typeof resolver === 'function') {
      try {
        const resolved = resolver(item.href);
        if (resolved?.id && item.label && !byChapterId.has(resolved.id)) {
          byChapterId.set(resolved.id, item.label.replace(/\s+/g, ' ').trim());
        }
      } catch {
        // Ignore unresolvable hrefs
      }
    }
    if (Array.isArray(item?.children) && item.children.length > 0) {
      flattenMobiToc(item.children, resolver, byChapterId);
    }
  }
  return byChapterId;
}

/**
 * Extracts metadata and chapters from DRM-free Kindle .mobi and .azw3 files client-side
 * using @lingo-reader/mobi-parser.
 */
export async function parseKindleFile(file, onProgress) {
  const lowerName = (file?.name || '').toLowerCase();
  const isAzw3 = lowerName.endsWith('.azw3') || lowerName.endsWith('.kf8');

  if (typeof onProgress === 'function') {
    onProgress(`Parsing DRM-free ${isAzw3 ? 'AZW3 (KF8)' : 'MOBI'} e-book…`);
  }

  let reader;
  try {
    reader = isAzw3 ? await initKf8File(file) : await initMobiFile(file);
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (/drm|encrypt|cipher|huff/i.test(msg)) {
      throw new Error(
        'This Kindle file appears to be DRM-protected or uses unsupported encryption. Only DRM-free .mobi and .azw3 files can be imported.'
      );
    }
    // Some .mobi files are dual-format or KF8 inside a .mobi wrapper; try fallback parser
    try {
      reader = isAzw3 ? await initMobiFile(file) : await initKf8File(file);
    } catch {
      throw new Error(
        `Could not parse "${file.name}". Please ensure this Kindle file is DRM-free (.mobi or .azw3). (${msg})`
      );
    }
  }

  try {
    const metadata = reader.getMetadata?.() || {};
    const title = String(metadata.title || '').trim();
    const author = Array.isArray(metadata.author)
      ? metadata.author.filter(Boolean).join(', ')
      : String(metadata.author || '').trim();

    const spine = reader.getSpine?.() || [];
    const toc = reader.getToc?.() || [];
    const tocByChapterId = flattenMobiToc(
      toc,
      (href) => reader.resolveHref?.(href),
      new Map()
    );

    const extracted = [];
    for (let i = 0; i < spine.length; i += 1) {
      const entry = spine[i];
      if (typeof onProgress === 'function') {
        onProgress(`Extracting Kindle section ${i + 1} of ${spine.length}…`);
      }

      const loaded = reader.loadChapter?.(entry.id);
      const html = loaded?.html || entry.text || '';
      const text = htmlToCleanText(html);

      if (countWords(text) >= 15) {
        const heading =
          tocByChapterId.get(entry.id) ||
          extractFirstHeadingFromHtml(html) ||
          `Chapter ${extracted.length + 1}`;
        extracted.push({
          title: heading,
          raw_text: text,
        });
      }
    }

    if (extracted.length === 0) {
      throw new Error(
        'No readable text could be extracted. Verify that this Kindle file is DRM-free.'
      );
    }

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
      reader?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
  }
}
