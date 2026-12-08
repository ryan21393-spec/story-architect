import { useState } from 'react';
import { Check, Loader2, Trash2, X } from 'lucide-react';
import { countWords, getChapterDisplayInfo } from '../utils/chapterSplitter.js';

export function ManageChaptersModal({
  bookTitle,
  chapters = [],
  onCancel,
  onRenameChapter,
  onDeleteChapter,
  onDeletePendingChapters,
}) {
  const [busyId, setBusyId] = useState('');
  const [clearingPending, setClearingPending] = useState(false);
  const [draftTitles, setDraftTitles] = useState({});
  const [error, setError] = useState('');

  const pendingCount = chapters.filter((c) => c.status === 'pending' || c.status === 'error').length;
  const purePendingCount = chapters.filter((c) => c.status === 'pending').length;

  const handleRename = async (chapter) => {
    const nextTitle = (draftTitles[chapter.id] ?? chapter.title).trim();
    if (!nextTitle || nextTitle === chapter.title) return;
    setError('');
    setBusyId(chapter.id);
    try {
      await onRenameChapter(chapter.id, nextTitle);
    } catch (err) {
      setError(err.message || 'Could not rename chapter.');
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteOne = async (chapter) => {
    setError('');
    setBusyId(chapter.id);
    try {
      await onDeleteChapter(chapter.id);
    } catch (err) {
      setError(err.message || 'Could not delete chapter.');
    } finally {
      setBusyId('');
    }
  };

  const handleClearPending = async () => {
    if (purePendingCount === 0) return;
    setError('');
    setClearingPending(true);
    try {
      await onDeletePendingChapters();
    } catch (err) {
      setError(err.message || 'Could not clear pending chapters.');
    } finally {
      setClearingPending(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-chapters-title"
      onClick={() => !clearingPending && !busyId && onCancel()}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="manage-chapters-title">Manage Chapters</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--ink-muted)', marginTop: 2 }}>
              Rename or remove chapters from <strong>{bookTitle}</strong>.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={clearingPending || Boolean(busyId)}
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="banner banner-error" style={{ marginBottom: 0 }}>{error}</div>}

          {purePendingCount > 0 && (
            <div
              className="banner banner-warning"
              style={{
                marginBottom: 0,
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>{purePendingCount}</strong> unanalyzed pending section
                {purePendingCount === 1 ? '' : 's'} can be cleared at once without touching
                completed chapters or artwork.
              </div>
              <button
                type="button"
                id="clear-pending-chapters-btn"
                className="btn btn-danger btn-sm"
                disabled={clearingPending || Boolean(busyId)}
                onClick={handleClearPending}
              >
                {clearingPending ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                Remove All Pending ({purePendingCount})
              </button>
            </div>
          )}

          <div className="review-chapter-list">
            {chapters.map((chapter) => {
              const info = getChapterDisplayInfo(chapter, chapters);
              const val = draftTitles[chapter.id] ?? chapter.title;
              const isDirty = val.trim() !== chapter.title && val.trim().length > 0;
              const isBusy = busyId === chapter.id;

              return (
                <div key={chapter.id} className="review-chapter-item">
                  <div className="review-chapter-row">
                    <span className="review-chapter-num">{info.badgeLabel}</span>
                    <input
                      type="text"
                      className="review-chapter-title-input"
                      value={val}
                      onChange={(e) =>
                        setDraftTitles((prev) => ({ ...prev, [chapter.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && isDirty) handleRename(chapter);
                      }}
                    />
                    <span
                      className={`badge ${
                        chapter.status === 'completed'
                          ? 'badge-new'
                          : chapter.status === 'error'
                            ? 'badge-main-plot'
                            : 'badge-neutral'
                      }`}
                    >
                      {chapter.status || 'pending'}
                    </span>
                    <span className="review-chapter-words">
                      {countWords(chapter.raw_text).toLocaleString()} words
                    </span>

                    <div className="review-chapter-actions">
                      {isDirty && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isBusy || clearingPending}
                          onClick={() => handleRename(chapter)}
                        >
                          {isBusy ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                          Save
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={isBusy || clearingPending || chapters.length <= 1}
                        onClick={() => handleDeleteOne(chapter)}
                        title={
                          chapters.length <= 1
                            ? 'A book must keep at least one chapter'
                            : `Delete ${chapter.title}`
                        }
                      >
                        {isBusy ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <div style={{ fontSize: '0.85rem', color: 'var(--ink-secondary)' }}>
            <strong>{chapters.length}</strong> total sections &middot;{' '}
            <strong>{chapters.length - pendingCount}</strong> analyzed
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={clearingPending || Boolean(busyId)}
            onClick={onCancel}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
