import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  Compass,
  Download,
  Layers,
  Library,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  formatSeriesOrderBadge,
  getBooksInSeries,
  groupLibraryBooks,
} from '../utils/bookSeries.js';

export function BookshelfView({
  books,
  loading,
  error,
  health,
  aiGenUnlocked = false,
  exportingPromptsTarget = null,
  loadingBulkUploadBookId = null,
  groupBySeries = true,
  selectedSeriesKey = null,
  onToggleGroupBySeries,
  onSelectSeries,
  onOpenUnlockModal,
  onExportBookPrompts,
  onOpenBulkUploadForBook,
  onOpenBook,
  onStartUpload,
  onRefresh,
  onRenameBook,
  onOpenBookSettings,
  onDeleteBook,
}) {
  const [editingBookId, setEditingBookId] = useState(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [savingBookId, setSavingBookId] = useState(null);
  const [renameError, setRenameError] = useState('');

  const missingEnv = health?.missingEnvVars || [];

  const { items: libraryItems } = useMemo(
    () => groupLibraryBooks(books, { groupBySeries }),
    [books, groupBySeries]
  );

  const seriesBooks = useMemo(
    () => (selectedSeriesKey ? getBooksInSeries(books, selectedSeriesKey) : []),
    [books, selectedSeriesKey]
  );

  const activeSeriesName =
    seriesBooks[0]?.series_name ||
    libraryItems.find((item) => item.kind === 'series' && item.seriesKey === selectedSeriesKey)
      ?.seriesName ||
    'Series';

  const isInsideSeriesView = Boolean(selectedSeriesKey);

  const startEditingBook = (book) => {
    setEditingBookId(book.id);
    setTitleDraft(book.title || '');
    setRenameError('');
  };

  const cancelEditingBook = () => {
    setEditingBookId(null);
    setTitleDraft('');
    setRenameError('');
  };

  const handleSaveBookTitle = async (book) => {
    if (!onRenameBook || savingBookId) return;
    const clean = titleDraft.trim();
    if (!clean) {
      setRenameError('Book title cannot be empty.');
      return;
    }
    if (clean === book.title) {
      cancelEditingBook();
      return;
    }
    setSavingBookId(book.id);
    setRenameError('');
    try {
      await onRenameBook(book.id, clean);
      cancelEditingBook();
    } catch (err) {
      setRenameError(err.message || 'Could not rename book.');
    } finally {
      setSavingBookId(null);
    }
  };

  const renderBookCard = (book, { insideSeries = false } = {}) => {
    const total = book.stats?.totalChapters || 0;
    const completed = book.stats?.completedChapters || 0;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const isEditing = editingBookId === book.id;
    const isSaving = savingBookId === book.id;
    const orderBadge = formatSeriesOrderBadge(book.series_order);
    const hasSeries = Boolean(String(book.series_name || '').trim());

    return (
      <article key={book.id} className="book-card">
        <div className="book-card-cover" onClick={() => onOpenBook(book.id)}>
          {book.stats?.coverImageUrl ? (
            <img src={book.stats.coverImageUrl} alt={book.title} loading="lazy" />
          ) : (
            <BookOpen size={36} strokeWidth={1.5} />
          )}
          {(insideSeries || hasSeries) && (
            <div className="book-cover-badges">
              {orderBadge && (
                <span className="series-order-badge">{orderBadge}</span>
              )}
              {!insideSeries && hasSeries && (
                <span className="series-cover-tag">{book.series_name}</span>
              )}
            </div>
          )}
        </div>

        <div className="book-card-body">
          <div>
            {isEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveBookTitle(book);
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="text"
                    className="text-input"
                    style={{ padding: '6px 10px', fontSize: '0.98rem' }}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') cancelEditingBook();
                    }}
                    autoFocus
                    disabled={isSaving}
                    aria-label="Edit book title"
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={isSaving || !titleDraft.trim()}
                    title="Save title"
                    aria-label="Save book title"
                  >
                    {isSaving ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isSaving}
                    onClick={cancelEditingBook}
                    title="Cancel"
                    aria-label="Cancel renaming book"
                  >
                    <X size={14} />
                  </button>
                </div>
                {renameError && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--accent-danger)' }}>
                    {renameError}
                  </div>
                )}
              </form>
            ) : (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <h2 className="book-card-title" onClick={() => onOpenBook(book.id)}>
                  {book.title}
                </h2>
                {onRenameBook && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ padding: 4, flexShrink: 0 }}
                    onClick={() => startEditingBook(book)}
                    title="Quick rename title"
                    aria-label={`Rename ${book.title}`}
                  >
                    <Pencil size={14} />
                  </button>
                )}
              </div>
            )}
            <div className="book-card-author">{book.author || 'Unknown Author'}</div>
          </div>

          {insideSeries && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <span className="badge badge-main-plot">
                {orderBadge || 'Unnumbered'}
              </span>
              <span className="badge badge-neutral">{book.series_name}</span>
            </div>
          )}

          <div className="book-card-metrics">
            <span>
              <BookOpen size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              {completed}/{total} chapters
            </span>
            <span>
              <Users size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              {book.stats?.characterCount || 0} characters
            </span>
            <span>
              <Compass size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              {(book.stats?.locationCount || 0) + (book.stats?.itemCount || 0)} world items
            </span>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.76rem',
                color: 'var(--ink-muted)',
                marginBottom: 5,
              }}
            >
              <span>Outline Progress</span>
              <span>{pct}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="book-card-footer">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onOpenBook(book.id)}
            >
              Open Story
            </button>
            {onOpenBookSettings && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenBookSettings(book)}
                title="Edit title, author, series name, and book number"
              >
                <Layers size={14} />
                Edit / Series
              </button>
            )}
            {onExportBookPrompts && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={exportingPromptsTarget?.bookId === book.id}
                  onClick={() => onExportBookPrompts(book, true)}
                  title="Download JSON prompts only for entities currently missing an image"
                >
                  {exportingPromptsTarget?.bookId === book.id &&
                  exportingPromptsTarget?.onlyMissingImages ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {exportingPromptsTarget?.bookId === book.id &&
                  exportingPromptsTarget?.onlyMissingImages
                    ? 'Exporting…'
                    : 'Export Missing Prompts (JSON)'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={exportingPromptsTarget?.bookId === book.id}
                  onClick={() => onExportBookPrompts(book, false)}
                  title="Download JSON prompts for all entities in this book (regenerate from scratch)"
                >
                  {exportingPromptsTarget?.bookId === book.id &&
                  !exportingPromptsTarget?.onlyMissingImages ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {exportingPromptsTarget?.bookId === book.id &&
                  !exportingPromptsTarget?.onlyMissingImages
                    ? 'Exporting…'
                    : 'Export All Prompts (JSON)'}
                </button>
              </>
            )}
            {onOpenBulkUploadForBook && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loadingBulkUploadBookId === book.id}
                onClick={() => onOpenBulkUploadForBook(book)}
                title="Select multiple generated images and auto-match them to characters, locations, items, and settings"
              >
                {loadingBulkUploadBookId === book.id ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Upload size={14} />
                )}
                {loadingBulkUploadBookId === book.id ? 'Loading…' : 'Bulk Upload Images'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                if (
                  window.confirm(
                    `Delete "${book.title}" and all its chapters, entities, and artwork?`
                  )
                ) {
                  onDeleteBook(book.id);
                }
              }}
              title="Delete book"
            >
              <Trash2 size={14} />
              Delete
            </button>
          </div>
        </div>
      </article>
    );
  };

  const renderSeriesStackCard = (group) => {
    const frontOrderLabel = formatSeriesOrderBadge(group.frontBook?.series_order);
    const previewTitles = group.books
      .slice(0, 3)
      .map((b) => {
        const ord = formatSeriesOrderBadge(b.series_order);
        return ord ? `${ord}: ${b.title}` : b.title;
      })
      .join(' · ');

    return (
      <div key={group.key} className="series-stack-shell">
        <article className="book-card series-stack-card">
          <div
            className="book-card-cover"
            onClick={() => onSelectSeries?.(group.seriesKey)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectSeries?.(group.seriesKey);
              }
            }}
            aria-label={`Open series ${group.seriesName} (${group.bookCount} ${
              group.bookCount === 1 ? 'book' : 'books'
            })`}
          >
            {group.coverImageUrl ? (
              <img src={group.coverImageUrl} alt={group.seriesName} loading="lazy" />
            ) : (
              <Layers size={38} strokeWidth={1.5} />
            )}
            <div className="book-cover-badges">
              <span className="series-count-pill">
                <Layers size={13} aria-hidden="true" />
                {group.bookCount} {group.bookCount === 1 ? 'book' : 'books'}
              </span>
              {frontOrderLabel && (
                <span className="series-cover-tag">Cover: {frontOrderLabel}</span>
              )}
            </div>
          </div>

          <div className="book-card-body">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <span className="badge badge-new">
                  <Layers size={11} aria-hidden="true" />
                  Series Stack
                </span>
                <span className="badge badge-neutral">
                  {group.bookCount} {group.bookCount === 1 ? 'book' : 'books'}
                </span>
              </div>
              <h2
                className="book-card-title"
                onClick={() => onSelectSeries?.(group.seriesKey)}
              >
                {group.seriesName}
              </h2>
              <div className="book-card-author">{group.authorsLabel}</div>
            </div>

            {previewTitles && (
              <p className="series-stack-preview">
                {previewTitles}
                {group.bookCount > 3 ? ` · +${group.bookCount - 3} more` : ''}
              </p>
            )}

            <div className="book-card-metrics">
              <span>
                <BookOpen size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                {group.stats.completedChapters}/{group.stats.totalChapters} chapters
              </span>
              <span>
                <Users size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                {group.stats.characterCount} characters
              </span>
              <span>
                <Compass size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                {group.stats.worldCount} world items
              </span>
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.76rem',
                  color: 'var(--ink-muted)',
                  marginBottom: 5,
                }}
              >
                <span>Series Outline Progress</span>
                <span>{group.stats.progressPct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${group.stats.progressPct}%` }} />
              </div>
            </div>

            <div className="book-card-footer">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onSelectSeries?.(group.seriesKey)}
              >
                <Layers size={14} />
                Open Series ({group.bookCount} {group.bookCount === 1 ? 'book' : 'books'})
              </button>
            </div>
          </div>
        </article>
      </div>
    );
  };

  return (
    <section>
      <header className="page-header">
        <div>
          {isInsideSeriesView ? (
            <>
              <div style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  id="back-to-library-btn"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onSelectSeries?.(null)}
                >
                  <ArrowLeft size={15} />
                  Back to Library
                </button>
              </div>
              <div className="page-eyebrow">
                Series Stack &middot; {seriesBooks.length}{' '}
                {seriesBooks.length === 1 ? 'book' : 'books'}
              </div>
              <h1>{activeSeriesName}</h1>
              <p className="page-subtitle">
                Books in this series sorted by book order. Open any volume to inspect its outline,
                or edit book numbers and series membership.
              </p>
            </>
          ) : (
            <>
              <div className="page-eyebrow">
                Archival Library &middot; {health?.schema || 'story_architect'}
              </div>
              <h1>Bookshelf</h1>
              <p className="page-subtitle">
                Open any saved story or stacked series to inspect chapter outlines, character
                encyclopedias, visual artwork cards, and cross-chapter Plot Grids.
              </p>
            </>
          )}
        </div>

        <div className="page-actions">
          {!isInsideSeriesView && onToggleGroupBySeries && (
            <button
              type="button"
              id="bookshelf-group-series-btn"
              className={`btn ${groupBySeries ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={groupBySeries}
              onClick={() => onToggleGroupBySeries(!groupBySeries)}
              title={
                groupBySeries
                  ? 'Collapse books in the same series into a single stack card'
                  : 'Show all books individually without series stacks'
              }
            >
              <Layers size={15} />
              Group by Series: {groupBySeries ? 'On' : 'Off'}
            </button>
          )}
          {onOpenUnlockModal && (
            <button
              type="button"
              id="bookshelf-unlock-ai-btn"
              className={`btn ${aiGenUnlocked ? 'btn-locked' : 'btn-secondary'}`}
              onClick={onOpenUnlockModal}
              title={
                aiGenUnlocked
                  ? 'AI Image Generation unlocked for this session'
                  : 'Enter password to unlock AI Image Generation'
              }
            >
              {aiGenUnlocked ? <Unlock size={15} /> : <Lock size={15} />}
              {aiGenUnlocked ? 'AI Gen Unlocked' : 'Unlock AI Gen'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            id="bookshelf-import-btn"
            className="btn btn-primary"
            onClick={onStartUpload}
          >
            <Plus size={16} />
            Import New Story
          </button>
        </div>
      </header>

      {missingEnv.length > 0 && (
        <div className="banner banner-warning">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Environment setup required:</strong> Missing{' '}
            <code>{missingEnv.join(', ')}</code>. Configure them in your <code>.env</code> or Render
            Web Service settings, run <code>supabase/schema.sql</code>, and expose the{' '}
            <code>{health?.schema || 'story_architect'}</code> schema in Supabase API settings.
          </div>
        </div>
      )}

      {error && (
        <div className="banner banner-error">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>{error}</div>
        </div>
      )}

      {loading && books.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Loader2 size={24} className="spin" />
          </div>
          <h3>Loading your bookshelf…</h3>
          <p>Connecting to Supabase schema {health?.schema || 'story_architect'}.</p>
        </div>
      ) : books.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Library size={26} />
          </div>
          <h2>Your shelf is awaiting its first manuscript</h2>
          <p>
            Paste raw text or upload a PDF, EPUB, DRM-free Kindle (.mobi / .azw3), or Word (.docx)
            file. Chapters are split client-side so you can review and refine them before saving.
          </p>
          <button type="button" className="btn btn-primary" onClick={onStartUpload}>
            <Plus size={16} />
            Import Your First Story
          </button>
        </div>
      ) : isInsideSeriesView ? (
        seriesBooks.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Layers size={26} />
            </div>
            <h3>No books remaining in "{activeSeriesName}"</h3>
            <p>Books may have been reassigned to another series or deleted.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onSelectSeries?.(null)}
            >
              <ArrowLeft size={16} />
              Back to Library
            </button>
          </div>
        ) : (
          <div className="bookshelf-grid">
            {seriesBooks.map((book) => renderBookCard(book, { insideSeries: true }))}
          </div>
        )
      ) : (
        <div className="bookshelf-grid">
          {libraryItems.map((item) =>
            item.kind === 'series'
              ? renderSeriesStackCard(item)
              : renderBookCard(item.book, { insideSeries: false })
          )}
        </div>
      )}
    </section>
  );
}
