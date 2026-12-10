import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_TOAST_MESSAGE,
  markdownToSemanticHtml,
  openNoteInGoogleDocs,
} from '../src/utils/openInGoogleDocs.ts';

test('markdownToSemanticHtml converts headings, bold, lists, and paragraphs cleanly', () => {
  const html = markdownToSemanticHtml({
    bookTitle: 'Inner Shadows',
    chapterLabel: 'Chapter 4',
    persona: 'olivia',
    noteTitle: 'Harbour Confrontation',
    markdownContent: [
      '## 1. Book Coaching',
      'Anchor **Clara** in urgency & resolve <script>alert(1)</script>.',
      '',
      '## 2. Scene Beats',
      '- Spot the *lantern* flare',
      '- Barricade the quay gate',
    ].join('\n'),
  });

  assert.match(html, /<h1>Harbour Confrontation<\/h1>/);
  assert.match(html, /<h2>1\. Book Coaching<\/h2>/);
  assert.match(html, /<h2>2\. Scene Beats<\/h2>/);
  assert.match(html, /<strong>Clara<\/strong>/);
  assert.match(html, /<ul><li>Spot the <em>lantern<\/em> flare<\/li><li>Barricade the quay gate<\/li><\/ul>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('openNoteInGoogleDocs uses direct Drive multipart upload when VITE_GOOGLE_CLIENT_ID is set', async () => {
  const fetchCalls = [];
  const openedWindows = [];

  class FakeClipboardItem {
    constructor(data) {
      this.data = data;
    }
  }

  const result = await openNoteInGoogleDocs({
    bookTitle: 'Inner Shadows',
    chapterLabel: 'Chapter 3',
    persona: 'chuck',
    noteTitle: 'Dockyard Duel',
    markdownContent: '## Battle Beats\n- Opening feint',
    clientId: 'test-client-id.apps.googleusercontent.com',
    requestAccessTokenImpl: async (cid) => {
      assert.equal(cid, 'test-client-id.apps.googleusercontent.com');
      return 'mock-oauth-token';
    },
    fetchImpl: async (url, init) => {
      fetchCalls.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 'doc_12345' }),
      };
    },
    openWindowImpl: (url, target, features) => {
      openedWindows.push({ url, target, features });
      return null;
    },
    clipboardItemCtor: FakeClipboardItem,
  });

  assert.equal(result.mode, 'drive_api');
  assert.equal(result.fileId, 'doc_12345');
  assert.equal(result.buttonLabel, 'Opened in Google Docs');
  assert.equal(fetchCalls.length, 1);
  assert.equal(
    fetchCalls[0].url,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart'
  );
  assert.equal(fetchCalls[0].init.headers.Authorization, 'Bearer mock-oauth-token');
  assert.match(
    fetchCalls[0].init.body,
    /"name":"Inner Shadows - Chapter 3 - Dockyard Duel"/
  );
  assert.match(
    fetchCalls[0].init.body,
    /"mimeType":"application\/vnd\.google-apps\.document"/
  );
  assert.match(fetchCalls[0].init.body, /<h2>Battle Beats<\/h2>/);
  assert.deepEqual(openedWindows, [
    {
      url: 'https://docs.google.com/document/d/doc_12345/edit',
      target: '_blank',
      features: 'noopener,noreferrer',
    },
  ]);
});

test('openNoteInGoogleDocs copies rich text and opens docs.new when VITE_GOOGLE_CLIENT_ID is empty', async () => {
  const clipboardWrites = [];
  const openedWindows = [];

  class FakeClipboardItem {
    constructor(data) {
      this.data = data;
    }
  }

  const result = await openNoteInGoogleDocs({
    bookTitle: 'Inner Shadows',
    chapterLabel: 'Chapter 5',
    persona: 'olivia',
    noteTitle: 'Council Betrayal',
    markdownContent: '## Scene Beats\n- **Envoy** drops the seal',
    clientId: '',
    clipboardItemCtor: FakeClipboardItem,
    clipboardImpl: {
      write: async (items) => {
        clipboardWrites.push(items);
      },
    },
    openWindowImpl: (url, target, features) => {
      openedWindows.push({ url, target, features });
      return null;
    },
  });

  assert.equal(result.mode, 'clipboard_fallback');
  assert.equal(result.buttonLabel, 'Copied & Opened docs.new');
  assert.equal(result.toastMessage, FALLBACK_TOAST_MESSAGE);
  assert.equal(clipboardWrites.length, 1);
  const writtenItem = clipboardWrites[0][0];
  assert.ok(writtenItem.data['text/html']);
  assert.ok(writtenItem.data['text/plain']);
  const writtenHtml = await writtenItem.data['text/html'].text();
  assert.match(writtenHtml, /<h2>Scene Beats<\/h2>/);
  assert.match(writtenHtml, /<strong>Envoy<\/strong>/);
  assert.doesNotMatch(writtenHtml, /<!DOCTYPE html>/);
  assert.deepEqual(openedWindows, [
    {
      url: 'https://docs.new',
      target: '_blank',
      features: 'noopener,noreferrer',
    },
  ]);
});

test('openNoteInGoogleDocs falls back cleanly to clipboard.writeText if ClipboardItem write rejects', async () => {
  const plainWrites = [];
  const openedWindows = [];

  class FakeClipboardItem {
    constructor(data) {
      this.data = data;
    }
  }

  const result = await openNoteInGoogleDocs({
    bookTitle: 'Inner Shadows',
    chapterLabel: 'Chapter 6',
    persona: 'chuck',
    noteTitle: 'Tower Siege',
    markdownContent: '## Battle Beats\n1. Charge the stairs',
    clientId: '',
    clipboardItemCtor: FakeClipboardItem,
    clipboardImpl: {
      write: async () => {
        throw new Error('ClipboardItem html write blocked');
      },
      writeText: async (text) => {
        plainWrites.push(text);
      },
    },
    openWindowImpl: (url, target, features) => {
      openedWindows.push({ url, target, features });
      return null;
    },
  });

  assert.equal(result.mode, 'clipboard_fallback');
  assert.equal(plainWrites.length, 1);
  assert.match(plainWrites[0], /Tower Siege/);
  assert.match(plainWrites[0], /1\. Charge the stairs/);
  assert.equal(openedWindows.length, 1);
  assert.equal(openedWindows[0].url, 'https://docs.new');
});

test('openNoteInGoogleDocs creates pre-populated doc via Apps Script proxy when appsScriptUrl is configured', async () => {
  const fetchCalls = [];
  const openedWindows = [];

  const result = await openNoteInGoogleDocs({
    bookTitle: 'Inner Shadows',
    chapterLabel: 'Chapter 7',
    persona: 'olivia',
    noteTitle: 'Gatehouse Reveal',
    markdownContent: '## Scene Beats\n- Envoy reveals the seal',
    appsScriptUrl: 'https://script.google.com/macros/s/abc123/exec',
    clientId: '',
    fetchImpl: async (url, init) => {
      fetchCalls.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: 'apps_doc_789',
          url: 'https://docs.google.com/document/d/apps_doc_789/edit',
        }),
      };
    },
    openWindowImpl: (url, target, features) => {
      openedWindows.push({ url, target, features });
      return null;
    },
  });

  assert.equal(result.mode, 'apps_script');
  assert.equal(result.fileId, 'apps_doc_789');
  assert.equal(result.buttonLabel, 'Opened in Google Docs');
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, '/api/workshop/export-google-doc');
  const sentBody = JSON.parse(fetchCalls[0].init.body);
  assert.equal(sentBody.appsScriptUrl, 'https://script.google.com/macros/s/abc123/exec');
  assert.equal(sentBody.noteTitle, 'Gatehouse Reveal');
  assert.match(sentBody.markdownContent, /Envoy reveals the seal/);
  assert.deepEqual(openedWindows, [
    {
      url: 'https://docs.google.com/document/d/apps_doc_789/edit',
      target: '_blank',
      features: 'noopener,noreferrer',
    },
  ]);
});


