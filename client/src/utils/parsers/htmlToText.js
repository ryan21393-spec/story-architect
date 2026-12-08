/**
 * Converts HTML fragments (from EPUB, MOBI/AZW3, or DOCX) into clean plain text
 * preserving paragraph breaks and optional heading titles.
 */
export function htmlToCleanText(html) {
  if (!html || typeof html !== 'string') return '';

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove non-content elements
  doc.querySelectorAll('script, style, noscript, nav, svg').forEach((el) => el.remove());

  const blockTags = new Set([
    'P',
    'DIV',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'BLOCKQUOTE',
    'SECTION',
    'ARTICLE',
    'TR',
    'HR',
  ]);

  const chunks = [];

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.textContent || '';
      if (value) chunks.push(value);
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName;
    if (tag === 'BR') {
      chunks.push('\n');
      return;
    }

    const isBlock = blockTags.has(tag);
    if (isBlock) chunks.push('\n\n');
    for (const child of node.childNodes) {
      walk(child);
    }
    if (isBlock) chunks.push('\n\n');
  }

  walk(doc.body || doc.documentElement);

  return chunks
    .join('')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractFirstHeadingFromHtml(html) {
  if (!html || typeof html !== 'string') return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const heading = doc.querySelector('h1, h2, h3');
  return heading ? heading.textContent.replace(/\s+/g, ' ').trim() : '';
}
