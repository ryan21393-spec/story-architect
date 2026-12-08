import { CheckCircle2, Loader2, Play, Plus, RefreshCw, Square } from 'lucide-react';

export function AnalysisRunnerBar({
  chapters,
  isRunning,
  currentChapterNumber,
  errorMessage,
  onStartSequential,
  onStopSequential,
  onReanalyzeAll,
  onOpenAddChapter,
}) {
  const total = chapters.length;
  const completed = chapters.filter((c) => c.status === 'completed').length;
  const pendingOrError = chapters.filter((c) => c.status !== 'completed');
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  if (total === 0) return null;

  return (
    <div className="runner-bar" aria-live="polite">
      <div className="runner-bar-top">
        <div className="runner-status">
          {isRunning ? (
            <>
              <Loader2 size={18} className="spin" style={{ color: 'var(--accent-primary)' }} />
              <span>
                Analyzing <strong>Section {currentChapterNumber}</strong> of {total} &mdash; saving
                each chapter to Supabase with rolling story state…
              </span>
            </>
          ) : completed === total ? (
            <>
              <CheckCircle2 size={18} style={{ color: 'var(--accent-emerald)' }} />
              <span>
                All <strong>{total}</strong> section{total === 1 ? '' : 's'} analyzed and indexed.
              </span>
            </>
          ) : (
            <span>
              <strong>
                {completed} / {total}
              </strong>{' '}
              sections analyzed ({pendingOrError.length} remaining)
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!isRunning && onOpenAddChapter && (
            <button
              type="button"
              id="runner-add-chapter-btn"
              className="btn btn-secondary btn-sm"
              onClick={onOpenAddChapter}
            >
              <Plus size={14} />
              Add Next Chapter
            </button>
          )}

          {!isRunning && completed > 0 && pendingOrError.length === 0 && onReanalyzeAll && (
            <button
              type="button"
              id="runner-reanalyze-all-btn"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                if (
                  window.confirm(
                    `Re-analyze all ${total} sections sequentially from Chapter 1? Existing portraits and custom artwork will be preserved.`
                  )
                ) {
                  onReanalyzeAll();
                }
              }}
              title="Re-run all sections sequentially from the beginning (preserves existing portraits)"
            >
              <RefreshCw size={14} />
              Re-analyze All
            </button>
          )}

          {isRunning ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onStopSequential}>
              <Square size={14} />
              Pause After Current
            </button>
          ) : (
            pendingOrError.length > 0 && (
              <button
                type="button"
                id="run-sequential-analysis-btn"
                className="btn btn-emerald btn-sm"
                onClick={onStartSequential}
              >
                <Play size={14} />
                {completed > 0 ? 'Resume Sequential Analysis' : 'Analyze All Chapters'}
              </button>
            )
          )}
        </div>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${percent}%` }} />
      </div>

      {errorMessage && (
        <div className="banner banner-error" style={{ marginBottom: 0, marginTop: 4 }}>
          {errorMessage}
        </div>
      )}
    </div>
  );
}
