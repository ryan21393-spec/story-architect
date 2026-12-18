async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
    ...options,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  return data;
}

export const api = {
  getHealth() {
    return requestJson('/api/health');
  },

  listBooks() {
    return requestJson('/api/books');
  },

  getBook(bookId) {
    return requestJson(`/api/books/${encodeURIComponent(bookId)}`);
  },

  createBook({ title, author, chapters, series_name, series_order }) {
    return requestJson('/api/books', {
      method: 'POST',
      body: JSON.stringify({ title, author, chapters, series_name, series_order }),
    });
  },

  updateBook(bookId, updates) {
    return requestJson(`/api/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  addChapters(bookId, chapters, { position = 'end', shiftChapterTitles = false } = {}) {
    return requestJson(`/api/books/${encodeURIComponent(bookId)}/chapters`, {
      method: 'POST',
      body: JSON.stringify({ chapters, position, shiftChapterTitles }),
    });
  },

  updateChapter(bookId, chapterId, updates) {
    return requestJson(
      `/api/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      }
    );
  },

  deleteChapter(bookId, chapterId) {
    return requestJson(
      `/api/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  deletePendingChapters(bookId) {
    return requestJson(
      `/api/books/${encodeURIComponent(bookId)}/chapters?status=pending`,
      {
        method: 'DELETE',
      }
    );
  },

  deleteBook(bookId) {
    return requestJson(`/api/books/${encodeURIComponent(bookId)}`, {
      method: 'DELETE',
    });
  },

  analyzeChapter({ bookId, chapterId }) {
    return requestJson('/api/analyze-chapter', {
      method: 'POST',
      body: JSON.stringify({ bookId, chapterId }),
    });
  },

  scanPlotGridCell({ bookId, chapterId, plotColumnName }) {
    return requestJson('/api/analyze-chapter/plot-cell', {
      method: 'POST',
      body: JSON.stringify({ bookId, chapterId, plotColumnName }),
    });
  },

  verifyImageGenPassword(password) {
    return requestJson('/api/verify-image-password', {
      method: 'POST',
      headers: {
        'x-image-gen-password': String(password || ''),
      },
      body: JSON.stringify({ password: String(password || '') }),
    });
  },

  generateImage({ entityId, visualPrompt, password, signal }) {
    let resolvedPassword = password;
    if (resolvedPassword === undefined) {
      try {
        resolvedPassword =
          typeof window !== 'undefined' && window.sessionStorage
            ? window.sessionStorage.getItem('story_architect_image_gen_password') || ''
            : '';
      } catch {
        resolvedPassword = '';
      }
    }
    const cleanPassword = String(resolvedPassword || '');
    return requestJson('/api/generate-image', {
      method: 'POST',
      signal,
      headers: cleanPassword
        ? {
            'x-image-gen-password': cleanPassword,
          }
        : undefined,
      body: JSON.stringify({
        entityId,
        visualPrompt,
        password: cleanPassword,
      }),
    });
  },

  uploadImage({ entityId, file, signal }) {
    const formData = new FormData();
    formData.append('entityId', entityId);
    formData.append('image', file);
    return requestJson('/api/upload-image', {
      method: 'POST',
      signal,
      body: formData,
    });
  },

  setEntityImageLock({ entityId, locked }) {
    return requestJson(`/api/entities/${encodeURIComponent(entityId)}/image-lock`, {
      method: 'PATCH',
      body: JSON.stringify({ locked: Boolean(locked) }),
    });
  },

  setBookMode({ bookId, mode }) {
    return requestJson(`/api/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    });
  },

  forkBook({ bookId, forkChapterNumber, title, whatIfPremise }) {
    return requestJson(`/api/books/${encodeURIComponent(bookId)}/fork`, {
      method: 'POST',
      body: JSON.stringify({ forkChapterNumber, title, whatIfPremise }),
    });
  },

  generateWorkshop({
    bookId,
    chapterId,
    persona,
    actionType,
    userPrompt,
    draftText,
    winnerCharacterId,
    opponentCharacterId,
    opponentCustomPowers,
  }) {
    return requestJson('/api/workshop/generate', {
      method: 'POST',
      body: JSON.stringify({
        bookId,
        chapterId: chapterId || null,
        persona,
        actionType,
        userPrompt,
        draftText,
        winnerCharacterId: winnerCharacterId || null,
        opponentCharacterId: opponentCharacterId || null,
        opponentCustomPowers: opponentCustomPowers || '',
      }),
    });
  },

  listWorkshopNotes(bookId) {
    return requestJson(`/api/workshop/notes?bookId=${encodeURIComponent(bookId)}`);
  },

  createWorkshopNote({
    bookId,
    chapterId,
    persona,
    actionType,
    title,
    inputPayload,
    outputMarkdown,
  }) {
    return requestJson('/api/workshop/notes', {
      method: 'POST',
      body: JSON.stringify({
        bookId,
        chapterId: chapterId || null,
        persona,
        actionType,
        title,
        inputPayload: inputPayload || {},
        outputMarkdown,
      }),
    });
  },

  updateWorkshopNote({ noteId, title, outputMarkdown, chapterId }) {
    return requestJson(`/api/workshop/notes/${encodeURIComponent(noteId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title, outputMarkdown, chapterId }),
    });
  },

  deleteWorkshopNote(noteId) {
    return requestJson(`/api/workshop/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    });
  },
};
