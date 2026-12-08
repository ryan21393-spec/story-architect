import {
  AlertTriangle,
  BookOpen,
  Compass,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';

export function BookshelfView({
  books,
  loading,
  error,
  health,
  onOpenBook,
  onStartUpload,
  onRefresh,
  onDeleteBook,
}) {
  const missingEnv = health?.missingEnvVars || [];

  return (
    <section>
      <header className="page-header">
        <div>
          <div className="page-eyebrow">Archival Library &middot; {health?.schema || 'story_architect'}</div>
          <h1>Bookshelf</h1>
          <p className="page-subtitle">
            Open any saved story to inspect its chapter-by-chapter literary outline, character
            etymology encyclopedia, visual artwork cards, and cross-chapter Plot Grid.
          </p>
        </div>

        <div className="page-actions">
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
      ) : (
        <div className="bookshelf-grid">
          {books.map((book) => {
            const total = book.stats?.totalChapters || 0;
            const completed = book.stats?.completedChapters || 0;
            const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

            return (
              <article key={book.id} className="book-card">
                <div className="book-card-cover" onClick={() => onOpenBook(book.id)}>
                  {book.stats?.coverImageUrl ? (
                    <img src={book.stats.coverImageUrl} alt={book.title} loading="lazy" />
                  ) : (
                    <BookOpen size={36} strokeWidth={1.5} />
                  )}
                </div>

                <div className="book-card-body">
                  <div>
                    <h2 className="book-card-title" onClick={() => onOpenBook(book.id)}>
                      {book.title}
                    </h2>
                    <div className="book-card-author">
                      {book.author || 'Unknown Author'}
                    </div>
                  </div>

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
          })}
        </div>
      )}
    </section>
  );
}
