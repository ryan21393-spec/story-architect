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

  createBook({ title, author, chapters }) {
    return requestJson('/api/books', {
      method: 'POST',
      body: JSON.stringify({ title, author, chapters }),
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

  generateImage({ entityId, visualPrompt }) {
    return requestJson('/api/generate-image', {
      method: 'POST',
      body: JSON.stringify({ entityId, visualPrompt }),
    });
  },

  uploadImage({ entityId, file }) {
    const formData = new FormData();
    formData.append('entityId', entityId);
    formData.append('image', file);
    return requestJson('/api/upload-image', {
      method: 'POST',
      body: formData,
    });
  },

  setEntityImageLock({ entityId, locked }) {
    return requestJson(`/api/entities/${encodeURIComponent(entityId)}/image-lock`, {
      method: 'PATCH',
      body: JSON.stringify({ locked: Boolean(locked) }),
    });
  },
};
