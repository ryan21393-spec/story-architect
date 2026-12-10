export interface OpenNoteInGoogleDocsOptions {
  bookTitle?: string;
  chapterLabel?: string;
  persona?: string;
  noteTitle: string;
  markdownContent: string;
  clientId?: string;
  fetchImpl?: typeof fetch;
  clipboardImpl?: {
    write?: (data: ClipboardItem[]) => Promise<void>;
    writeText?: (text: string) => Promise<void>;
  };
  clipboardItemCtor?: typeof ClipboardItem;
  openWindowImpl?: (url?: string | URL, target?: string, features?: string) => Window | null;
  requestAccessTokenImpl?: (clientId: string) => Promise<string>;
}

export interface OpenNoteInGoogleDocsResult {
  mode: 'drive_api' | 'clipboard_fallback';
  url: string;
  fileId?: string;
  buttonLabel: 'Opened in Google Docs' | 'Copied & Opened docs.new';
  toastMessage?: string;
}

export const FALLBACK_TOAST_MESSAGE =
  'Note copied with formatting — press Ctrl+V (or Paste) in your new Google Doc.';

const GOOGLE_CLIENT_ID_STORAGE_KEY = 'story_architect_google_client_id';
let runtimeGoogleClientId = '';

export function setRuntimeGoogleClientId(clientId?: string): void {
  runtimeGoogleClientId = String(clientId || '').trim();
}

export function getStoredGoogleClientId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return String(window.localStorage.getItem(GOOGLE_CLIENT_ID_STORAGE_KEY) || '').trim();
    }
  } catch {
    // Ignore storage access failures in private/sandboxed contexts
  }
  return '';
}

export function setStoredGoogleClientId(clientId: string): void {
  const clean = String(clientId || '').trim();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (clean) {
        window.localStorage.setItem(GOOGLE_CLIENT_ID_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(GOOGLE_CLIENT_ID_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage access failures
  }
}

export function getConfiguredGoogleClientId(): string {
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  )?.env;
  return (
    String(metaEnv?.VITE_GOOGLE_CLIENT_ID || '').trim() ||
    runtimeGoogleClientId ||
    getStoredGoogleClientId()
  );
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineHtml(text: string): string {
  const escaped = escapeHtml(text);
  // Process inline code first, then bold, then italic cleanly
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
}

export function formatPersonaLabel(persona?: string): string {
  const clean = String(persona || '').trim().toLowerCase();
  if (clean === 'chuck') return 'Chuck (Fight Architect)';
  if (clean === 'olivia') return 'Olivia (Novel Architect)';
  return clean ? clean : 'AI Architect';
}

export function buildDocumentTitle({
  bookTitle,
  chapterLabel,
  noteTitle,
}: {
  bookTitle?: string;
  chapterLabel?: string;
  noteTitle: string;
}): string {
  const parts = [bookTitle, chapterLabel, noteTitle]
    .map((part) => String(part || '').trim())
    .filter(Boolean);
  return parts.join(' - ') || 'Workshop Note';
}

export function markdownToHtmlFragment({
  bookTitle,
  chapterLabel,
  persona,
  noteTitle,
  markdownContent,
}: {
  bookTitle?: string;
  chapterLabel?: string;
  persona?: string;
  noteTitle: string;
  markdownContent: string;
}): string {
  const lines = String(markdownContent || '').replace(/\r\n/g, '\n').split('\n');
  const htmlBlocks: string[] = [];

  const cleanTitle = String(noteTitle || '').trim();
  const cleanBook = String(bookTitle || '').trim();
  const cleanChapter = String(chapterLabel || '').trim();
  const personaText = formatPersonaLabel(persona);

  if (cleanTitle) {
    htmlBlocks.push(`<h1>${escapeHtml(cleanTitle)}</h1>`);
  }

  const metaParts: string[] = [];
  if (cleanBook) metaParts.push(`<strong>Book:</strong> ${escapeHtml(cleanBook)}`);
  if (cleanChapter) metaParts.push(`<strong>Section:</strong> ${escapeHtml(cleanChapter)}`);
  if (persona) metaParts.push(`<strong>Architect:</strong> ${escapeHtml(personaText)}`);
  if (metaParts.length > 0) {
    htmlBlocks.push(`<p>${metaParts.join(' &middot; ')}</p>`);
  }

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      htmlBlocks.push('<hr />');
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const tag = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
      htmlBlocks.push(`<${tag}>${formatInlineHtml(headingMatch[2].trim())}</${tag}>`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      htmlBlocks.push(`<blockquote><p>${formatInlineHtml(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*[-*+]\s+/, '').trim();
        items.push(`<li>${formatInlineHtml(itemText)}</li>`);
        i += 1;
      }
      htmlBlocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, '').trim();
        items.push(`<li>${formatInlineHtml(itemText)}</li>`);
        i += 1;
      }
      htmlBlocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^---+$/.test(lines[i].trim()) &&
      !/^\*\*\*+$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    htmlBlocks.push(`<p>${formatInlineHtml(paraLines.join(' '))}</p>`);
  }

  return htmlBlocks.join('\n');
}

export function markdownToSemanticHtml(
  params: {
    bookTitle?: string;
    chapterLabel?: string;
    persona?: string;
    noteTitle: string;
    markdownContent: string;
  }
): string {
  const bodyHtml = markdownToHtmlFragment(params);
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head><meta charset="utf-8" /></head>',
    `<body>${bodyHtml}</body>`,
    '</html>',
  ].join('\n');
}

export function buildPlainTextNote({
  bookTitle,
  chapterLabel,
  persona,
  noteTitle,
  markdownContent,
}: {
  bookTitle?: string;
  chapterLabel?: string;
  persona?: string;
  noteTitle: string;
  markdownContent: string;
}): string {
  const headerLines: string[] = [];
  if (noteTitle?.trim()) headerLines.push(`# ${noteTitle.trim()}`);
  const meta: string[] = [];
  if (bookTitle?.trim()) meta.push(`Book: ${bookTitle.trim()}`);
  if (chapterLabel?.trim()) meta.push(`Section: ${chapterLabel.trim()}`);
  if (persona?.trim()) meta.push(`Architect: ${formatPersonaLabel(persona)}`);
  if (meta.length > 0) headerLines.push(meta.join(' | '));
  return [headerLines.join('\n'), String(markdownContent || '').trim()]
    .filter(Boolean)
    .join('\n\n');
}

let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services require a browser environment.'));
  }

  const win = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]'
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Failed to load Google Sign-In script.')),
          { once: true }
        );
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiScriptPromise = null;
        reject(new Error('Failed to load Google Sign-In script.'));
      };
      document.head.appendChild(script);
    });
  }

  return gsiScriptPromise;
}

async function defaultRequestGoogleAccessToken(clientId: string): Promise<string> {
  await loadGoogleIdentityScript();
  const win = window as unknown as {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: {
              access_token?: string;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => { requestAccessToken: (overrideConfig?: { prompt?: string }) => void };
        };
      };
    };
  };

  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Google OAuth client could not be initialized.');
  }

  return new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (response) => {
        if (response?.error || !response?.access_token) {
          reject(
            new Error(
              response?.error_description || response?.error || 'Google Drive authorization failed.'
            )
          );
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || err?.type || 'Google authorization popup was closed.'));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

export async function openNoteInGoogleDocs({
  bookTitle,
  chapterLabel,
  persona,
  noteTitle,
  markdownContent,
  clientId,
  fetchImpl,
  clipboardImpl,
  clipboardItemCtor,
  openWindowImpl,
  requestAccessTokenImpl,
}: OpenNoteInGoogleDocsOptions): Promise<OpenNoteInGoogleDocsResult> {
  const cleanMarkdown = String(markdownContent || '').trim();
  if (!cleanMarkdown) {
    throw new Error('Cannot export an empty note to Google Docs.');
  }

  const resolvedClientId = String(
    clientId !== undefined ? clientId : getConfiguredGoogleClientId()
  ).trim();
  const doFetch = fetchImpl || globalThis.fetch;
  const doOpenWindow =
    openWindowImpl ||
    (typeof window !== 'undefined' ? window.open.bind(window) : undefined);

  const htmlFragment = markdownToHtmlFragment({
    bookTitle,
    chapterLabel,
    persona,
    noteTitle,
    markdownContent: cleanMarkdown,
  });
  const htmlDocument = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head><meta charset="utf-8" /></head>',
    `<body>${htmlFragment}</body>`,
    '</html>',
  ].join('\n');

  const plainText = buildPlainTextNote({
    bookTitle,
    chapterLabel,
    persona,
    noteTitle,
    markdownContent: cleanMarkdown,
  });

  // Path 1: Direct Google Drive API upload when a Google OAuth Client ID is configured
  if (resolvedClientId) {
    const requestToken = requestAccessTokenImpl || defaultRequestGoogleAccessToken;
    const accessToken = await requestToken(resolvedClientId);

    const metadata = {
      name: buildDocumentTitle({ bookTitle, chapterLabel, noteTitle }),
      mimeType: 'application/vnd.google-apps.document',
    };

    const boundary = `story_architect_doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      '',
      htmlDocument,
      `--${boundary}--`,
      '',
    ].join('\r\n');

    const uploadResponse = await doFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );

    if (!uploadResponse.ok) {
      const errorText = await uploadResponse.text().catch(() => '');
      throw new Error(
        `Google Drive upload failed (${uploadResponse.status})${errorText ? `: ${errorText}` : '.'}`
      );
    }

    const file = (await uploadResponse.json()) as { id?: string };
    if (!file?.id) {
      throw new Error('Google Drive API did not return a created document ID.');
    }

    const docUrl = `https://docs.google.com/document/d/${encodeURIComponent(file.id)}/edit`;
    if (doOpenWindow) {
      doOpenWindow(docUrl, '_blank', 'noopener,noreferrer');
    }

    return {
      mode: 'drive_api',
      fileId: file.id,
      url: docUrl,
      buttonLabel: 'Opened in Google Docs',
    };
  }

  // Path 2: Instant zero-auth fallback when no Google OAuth Client ID is set
  const clipboard =
    clipboardImpl || (typeof navigator !== 'undefined' ? navigator.clipboard : undefined);
  const ItemCtor =
    clipboardItemCtor || (typeof ClipboardItem !== 'undefined' ? ClipboardItem : undefined);

  let copied = false;
  if (clipboard?.write && ItemCtor) {
    try {
      const item = new ItemCtor({
        'text/html': new Blob([htmlFragment], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
      });
      await clipboard.write([item]);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied && clipboard?.writeText) {
    await clipboard.writeText(plainText);
    copied = true;
  }

  if (!copied) {
    throw new Error('Clipboard access is unavailable in this browser.');
  }

  const fallbackUrl = 'https://docs.new';
  if (doOpenWindow) {
    doOpenWindow(fallbackUrl, '_blank', 'noopener,noreferrer');
  }

  return {
    mode: 'clipboard_fallback',
    url: fallbackUrl,
    buttonLabel: 'Copied & Opened docs.new',
    toastMessage: FALLBACK_TOAST_MESSAGE,
  };
}
