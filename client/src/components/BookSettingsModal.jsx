import { useEffect, useState } from 'react';
import { Check, Layers, Loader2, X } from 'lucide-react';
import { parseSeriesOrderInput } from '../utils/bookSeries.js';

export default function BookSettingsModal({
  isOpen,
  book,
  existingSeriesNames = [],
  onClose,
  onSaveBookSettings,
}) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [seriesName, setSeriesName] = useState('');
  const [seriesOrderDraft, setSeriesOrderDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !book) return;
    setTitle(book.title || '');
    setAuthor(book.author || '');
    setSeriesName(book.series_name || '');
    setSeriesOrderDraft(
      book.series_order !== null && book.series_order !== undefined && book.series_order !== ''
        ? String(book.series_order)
        : ''
    );
    setSaving(false);
    setError('');
  }, [isOpen, book]);

  if (!isOpen || !book) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Book title is required.');
      return;
    }

    const cleanSeriesName = seriesName.trim();
    const parsedOrder = parseSeriesOrderInput(seriesOrderDraft);
    if (Number.isNaN(parsedOrder)) {
      setError('Book # in Series must be a valid non-negative number (e.g., 1, 1.5, or 2).');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSaveBookSettings(book.id, {
        title: cleanTitle,
        author: author.trim(),
        series_name: cleanSeriesName || null,
        series_order: cleanSeriesName ? parsedOrder : null,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to save book settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-dialog modal-narrow">
        <div className="modal-header">
          <div>
            <div className="page-eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Layers size={13} aria-hidden="true" />
              Book &amp; Series Settings
            </div>
            <h2 id="book-settings-modal-title" style={{ margin: 0, fontSize: '1.25rem' }}>
              Edit Book Details
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={saving}
            aria-label="Close book settings dialog"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="banner banner-error" style={{ marginBottom: 0 }}>{error}</div>}

            <div className="field-group">
              <label className="field-label" htmlFor="edit-book-title-input">
                Book Title
              </label>
              <input
                id="edit-book-title-input"
                type="text"
                className="text-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={saving}
                required
                autoFocus
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="edit-book-author-input">
                Author (optional)
              </label>
              <input
                id="edit-book-author-input"
                type="text"
                className="text-input"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Author name"
                disabled={saving}
              />
            </div>

            <div className="form-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="edit-book-series-name-input">
                  Series Name (optional)
                </label>
                <input
                  id="edit-book-series-name-input"
                  type="text"
                  className="text-input"
                  list="book-settings-series-suggestions"
                  value={seriesName}
                  onChange={(e) => setSeriesName(e.target.value)}
                  placeholder="Leave blank for standalone card"
                  disabled={saving}
                />
                <datalist id="book-settings-series-suggestions">
                  {existingSeriesNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="edit-book-series-order-input">
                  Book # in Series (optional)
                </label>
                <input
                  id="edit-book-series-order-input"
                  type="number"
                  step="any"
                  min="0"
                  className="text-input"
                  value={seriesOrderDraft}
                  onChange={(e) => setSeriesOrderDraft(e.target.value)}
                  placeholder="e.g., 1, 2, or 1.5"
                  disabled={saving}
                />
              </div>
            </div>

            {existingSeriesNames.length > 0 && (
              <div>
                <div className="meta-kv-label" style={{ marginBottom: 6 }}>
                  Existing Series Suggestions
                </div>
                <div className="chapter-chip-list">
                  {existingSeriesNames.map((name) => {
                    const active = seriesName.trim().toLowerCase() === name.toLowerCase();
                    return (
                      <button
                        key={name}
                        type="button"
                        className="chapter-jump-chip"
                        style={
                          active
                            ? {
                                background: 'var(--accent-primary)',
                                color: 'var(--ink-inverse)',
                                borderColor: 'var(--accent-primary)',
                              }
                            : undefined
                        }
                        onClick={() => setSeriesName(name)}
                        disabled={saving}
                      >
                        {name}
                      </button>
                    );
                  })}
                  {seriesName.trim() && (
                    <button
                      type="button"
                      className="chapter-jump-chip"
                      onClick={() => {
                        setSeriesName('');
                        setSeriesOrderDraft('');
                      }}
                      disabled={saving}
                    >
                      Clear Series (Standalone)
                    </button>
                  )}
                </div>
              </div>
            )}

            <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', margin: 0 }}>
              Books sharing the same Series Name (case-insensitive) collapse into a stacked card on
              the Library page sorted by Book # (supports decimals like <code>1.5</code> for novellas).
            </p>
          </div>

          <div className="modal-footer" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              id="book-settings-save-btn"
              className="btn btn-primary"
              disabled={saving || !title.trim()}
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <Check size={16} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
