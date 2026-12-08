import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Grid3X3,
  Loader2,
  Pause,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  buildPlotGridMatrix,
  plotGridToCsv,
  plotGridToMarkdown,
  triggerTextDownload,
} from '../utils/plotGridExport.js';

function slugify(text) {
  return String(text || 'story-architect')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function PlotGridView({
  book,
  chapters,
  plotGridCells,
  onJumpToChapterId,
  onScanPlotCell,
  onAddSubplotColumn,
  onReanalyzeAll,
  isAnalyzingSequential = false,
  analyzingChapterNumber = null,
  onStopSequentialAnalysis,
}) {
  const [selectedCell, setSelectedCell] = useState(null);
  const [scanModal, setScanModal] = useState(null);
  const [addSubplotModal, setAddSubplotModal] = useState(null);
  const gridWrapperRef = useRef(null);
  const [scrollState, setScrollState] = useState({
    hasHorizontalOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const subplotColumns = book?.rolling_state?.subplotColumns || ['Main Plot'];

  const { columns, rows } = useMemo(
    () => buildPlotGridMatrix(chapters, plotGridCells, subplotColumns),
    [chapters, plotGridCells, subplotColumns]
  );

  const updateScrollState = useCallback(() => {
    const el = gridWrapperRef.current;
    if (!el) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    setScrollState({
      hasHorizontalOverflow: maxScrollLeft > 4,
      canScrollLeft: el.scrollLeft > 4,
      canScrollRight: el.scrollLeft < maxScrollLeft - 4,
    });
  }, []);

  useEffect(() => {
    updateScrollState();
    const timer = setTimeout(updateScrollState, 80);
    window.addEventListener('resize', updateScrollState);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [columns.length, rows.length, updateScrollState]);

  const scrollHorizontally = (delta) => {
    const el = gridWrapperRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleExportCsv = () => {
    const csv = plotGridToCsv(chapters, plotGridCells, subplotColumns);
    triggerTextDownload(`${slugify(book?.title)}-plot-grid.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportMarkdown = () => {
    const md = plotGridToMarkdown(book?.title, chapters, plotGridCells, subplotColumns);
    triggerTextDownload(
      `${slugify(book?.title)}-plot-grid.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const openAddSubplot = () => {
    setAddSubplotModal({ name: '', saving: false, error: '' });
  };

  const handleSubmitSubplot = async (e) => {
    e.preventDefault();
    if (!addSubplotModal || addSubplotModal.saving || !onAddSubplotColumn) return;
    const name = addSubplotModal.name.trim();
    if (!name) {
      setAddSubplotModal((prev) => (prev ? { ...prev, error: 'Enter a subplot name.' } : null));
      return;
    }
    setAddSubplotModal((prev) => (prev ? { ...prev, saving: true, error: '' } : null));
    try {
      await onAddSubplotColumn(name);
      setAddSubplotModal(null);
      setTimeout(() => {
        const el = gridWrapperRef.current;
        if (el) el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
      }, 80);
    } catch (err) {
      setAddSubplotModal((prev) =>
        prev
          ? {
              ...prev,
              saving: false,
              error: err?.message || 'Could not add subplot column.',
            }
          : null
      );
    }
  };

  const openScanPrompt = (row, cell) => {
    if (!onScanPlotCell) return;
    setScanModal({
      chapterId: row.chapterId,
      chapterNumber: row.chapterNumber,
      chapterTitle: row.chapterTitle,
      badgeLabel: row.displayInfo.badgeLabel,
      dropdownLabel: row.displayInfo.dropdownLabel,
      columnName: cell.columnName,
      isMainPlot: cell.isMainPlot,
      status: 'confirm',
      rationale: '',
      errorMessage: '',
    });
  };

  const handleConfirmScan = async () => {
    if (!scanModal || !onScanPlotCell || scanModal.status === 'scanning') return;
    const target = scanModal;
    setScanModal((prev) =>
      prev ? { ...prev, status: 'scanning', errorMessage: '', rationale: '' } : null
    );

    try {
      const result = await onScanPlotCell({
        chapterId: target.chapterId,
        plotColumnName: target.columnName,
      });

      if (result?.found && result?.summary) {
        setScanModal(null);
        setSelectedCell({
          chapterId: target.chapterId,
          chapterNumber: target.chapterNumber,
          chapterTitle: target.chapterTitle,
          badgeLabel: target.badgeLabel,
          dropdownLabel: target.dropdownLabel,
          columnName: result.cell?.plot_column_name || target.columnName,
          isMainPlot: target.isMainPlot,
          summary: result.summary,
          justScanned: true,
        });
      } else {
        setScanModal((prev) =>
          prev
            ? {
                ...prev,
                status: 'not-found',
                rationale:
                  result?.rationale ||
                  `Nothing related to "${target.columnName}" occurred in ${target.badgeLabel}.`,
              }
            : null
        );
      }
    } catch (err) {
      setScanModal((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              errorMessage: err?.message || 'Could not scan chapter for this plot thread.',
            }
          : null
      );
    }
  };

  const completedCount = chapters.filter((c) => c.status === 'completed').length;
  const subplotCount = Math.max(0, columns.length - 1);

  return (
    <section className="plot-grid-section">
      <header className="page-header">
        <div>
          <div className="page-eyebrow">{book.title} &middot; Narrative Architecture</div>
          <h1>Plot Grid</h1>
          <p className="page-subtitle">
            Track how the <strong>Main Plot</strong> and every <strong>Running Subplot</strong>{' '}
            advance chapter by chapter. Click any filled cell to inspect beat details, or click any
            empty <strong>—</strong> cell to scan that chapter for events in that thread.
          </p>
        </div>

        <div className="page-actions">
          {onAddSubplotColumn && (
            <button
              type="button"
              id="add-subplot-column-btn"
              className="btn btn-secondary btn-sm"
              onClick={openAddSubplot}
            >
              <Plus size={15} />
              Add Subplot
            </button>
          )}
          {onReanalyzeAll &&
            (isAnalyzingSequential ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onStopSequentialAnalysis}
              >
                <Pause size={14} />
                Pause ({analyzingChapterNumber ? `Ch. ${analyzingChapterNumber}` : 'Running'})
              </button>
            ) : (
              completedCount > 0 && (
                <button
                  type="button"
                  id="plot-grid-reanalyze-all-btn"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Re-analyze all ${chapters.length} chapters sequentially to discover new subplots and refresh the entire Plot Grid? Existing portraits will be preserved.`
                      )
                    ) {
                      onReanalyzeAll();
                    }
                  }}
                >
                  <RefreshCw size={14} />
                  Re-analyze All
                </button>
              )
            ))}
          <button
            type="button"
            id="export-plot-csv-btn"
            className="btn btn-secondary btn-sm"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
          >
            <FileSpreadsheet size={15} />
            Export CSV
          </button>
          <button
            type="button"
            id="export-plot-md-btn"
            className="btn btn-secondary btn-sm"
            onClick={handleExportMarkdown}
            disabled={rows.length === 0}
          >
            <FileText size={15} />
            Export Markdown
          </button>
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Grid3X3 size={26} />
          </div>
          <h3>Plot Grid awaits chapter analysis</h3>
          <p>Analyze one or more chapters to populate the Main Plot and Running Subplot threads.</p>
        </div>
      ) : (
        <>
          <div className="plot-grid-toolbar">
            <div className="plot-grid-stats">
              <span>
                <strong>{rows.length}</strong> chapters &middot;{' '}
                <strong>Main Plot</strong> +{' '}
                <strong>
                  {subplotCount} {subplotCount === 1 ? 'subplot' : 'subplots'}
                </strong>
              </span>
              {scrollState.hasHorizontalOverflow && (
                <span style={{ color: 'var(--ink-muted)' }}>
                  &middot; Scroll sideways to view all threads
                </span>
              )}
            </div>

            {scrollState.hasHorizontalOverflow && (
              <div className="plot-grid-scroll-controls">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => scrollHorizontally(-320)}
                  disabled={!scrollState.canScrollLeft}
                  aria-label="Scroll Plot Grid left"
                >
                  <ChevronLeft size={15} />
                  Left
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => scrollHorizontally(320)}
                  disabled={!scrollState.canScrollRight}
                  aria-label="Scroll Plot Grid right"
                >
                  Right
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
          </div>

          <div
            ref={gridWrapperRef}
            className="plot-grid-wrapper"
            onScroll={updateScrollState}
          >
            <table className="plot-grid-table">
              <thead>
                <tr>
                  <th className="chapter-col-head">Chapter</th>
                  {columns.map((col, idx) => (
                    <th
                      key={col}
                      className={idx === 0 || col.toLowerCase() === 'main plot' ? 'main-plot-col' : ''}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.chapterId}>
                  <td className="chapter-col-cell">
                    <button
                      type="button"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        textAlign: 'left',
                        width: '100%',
                      }}
                      onClick={() => onJumpToChapterId(row.chapterId)}
                      title={`Jump to ${row.chapterTitle}`}
                    >
                      <div className="chapter-num-mono" style={{ marginBottom: 2 }}>
                        {row.displayInfo.badgeLabel}
                      </div>
                      <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.98rem' }}>
                        {row.chapterTitle}
                      </div>
                    </button>
                  </td>

                  {row.cells.map((cell) =>
                    cell.isActive ? (
                      <td
                        key={cell.columnName}
                        className="active-cell"
                        onClick={() =>
                          setSelectedCell({
                            chapterId: row.chapterId,
                            chapterNumber: row.chapterNumber,
                            chapterTitle: row.chapterTitle,
                            badgeLabel: row.displayInfo.badgeLabel,
                            dropdownLabel: row.displayInfo.dropdownLabel,
                            columnName: cell.columnName,
                            isMainPlot: cell.isMainPlot,
                            summary: cell.summary,
                          })
                        }
                      >
                        <button type="button" className="plot-grid-cell-btn">
                          {cell.summary}
                        </button>
                      </td>
                    ) : (
                      <td
                        key={cell.columnName}
                        className="inactive-cell"
                        onClick={() => openScanPrompt(row, cell)}
                      >
                        <button
                          type="button"
                          className="plot-grid-empty-btn"
                          aria-label={`Scan ${row.displayInfo.badgeLabel} for ${cell.columnName}`}
                          title={`Scan ${row.displayInfo.badgeLabel} for "${cell.columnName}"`}
                        >
                          <span className="dash-label">—</span>
                          <span className="scan-hint-label">
                            <Search size={12} />
                            Scan
                          </span>
                        </button>
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {selectedCell && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plot-cell-modal-title"
          onClick={() => setSelectedCell(null)}
        >
          <div className="modal-dialog modal-narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ marginBottom: 6 }}>
                  <span
                    className={`badge ${
                      selectedCell.isMainPlot ? 'badge-main-plot' : 'badge-neutral'
                    }`}
                  >
                    {selectedCell.columnName}
                  </span>
                </div>
                <h2 id="plot-cell-modal-title">{selectedCell.dropdownLabel}</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedCell(null)}
                aria-label="Close cell details"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              {selectedCell.justScanned && (
                <div
                  className="banner banner-info"
                  style={{ marginBottom: 12, padding: '8px 12px', fontSize: '0.86rem' }}
                >
                  <CheckCircle2 size={16} />
                  <span>Found thread activity and added it to the Plot Grid.</span>
                </div>
              )}
              <p style={{ fontSize: '1rem', lineHeight: 1.7, color: 'var(--ink-primary)' }}>
                {selectedCell.summary}
              </p>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelectedCell(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const id = selectedCell.chapterId;
                  setSelectedCell(null);
                  onJumpToChapterId(id);
                }}
              >
                Jump to {selectedCell.badgeLabel}
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {scanModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plot-scan-modal-title"
          onClick={() => {
            if (scanModal.status !== 'scanning') setScanModal(null);
          }}
        >
          <div className="modal-dialog modal-narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ marginBottom: 6 }}>
                  <span
                    className={`badge ${
                      scanModal.isMainPlot ? 'badge-main-plot' : 'badge-neutral'
                    }`}
                  >
                    {scanModal.columnName}
                  </span>
                </div>
                <h2 id="plot-scan-modal-title">{scanModal.dropdownLabel}</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={scanModal.status === 'scanning'}
                onClick={() => setScanModal(null)}
                aria-label="Close scan dialog"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              {scanModal.status === 'confirm' && (
                <p style={{ fontSize: '0.96rem', lineHeight: 1.65, color: 'var(--ink-primary)' }}>
                  Nothing is currently recorded under{' '}
                  <strong>“{scanModal.columnName}”</strong> for{' '}
                  <strong>{scanModal.badgeLabel}</strong>. Would you like to scan the chapter text
                  to see if anything happened in this plot thread?
                </p>
              )}

              {scanModal.status === 'scanning' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 0',
                    color: 'var(--ink-primary)',
                  }}
                >
                  <Loader2 size={20} className="spin" style={{ color: 'var(--accent-primary)' }} />
                  <span>
                    Scanning <strong>{scanModal.badgeLabel}</strong> for{' '}
                    <strong>“{scanModal.columnName}”</strong>…
                  </span>
                </div>
              )}

              {scanModal.status === 'not-found' && (
                <div>
                  <p
                    style={{
                      fontSize: '0.96rem',
                      fontWeight: 600,
                      color: 'var(--ink-primary)',
                      marginBottom: 8,
                    }}
                  >
                    No activity found for “{scanModal.columnName}” in {scanModal.badgeLabel}.
                  </p>
                  {scanModal.rationale && (
                    <p style={{ fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--ink-secondary)' }}>
                      {scanModal.rationale}
                    </p>
                  )}
                </div>
              )}

              {scanModal.status === 'error' && (
                <div className="banner banner-error" role="alert">
                  <span>{scanModal.errorMessage}</span>
                </div>
              )}
            </div>

            <div className="modal-footer">
              {scanModal.status === 'confirm' && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setScanModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    id="confirm-scan-plot-cell-btn"
                    className="btn btn-primary btn-sm"
                    onClick={handleConfirmScan}
                  >
                    <Search size={14} />
                    Scan {scanModal.badgeLabel}
                  </button>
                </>
              )}

              {scanModal.status === 'scanning' && (
                <button type="button" className="btn btn-secondary btn-sm" disabled>
                  Scanning…
                </button>
              )}

              {scanModal.status === 'not-found' && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setScanModal(null)}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const id = scanModal.chapterId;
                      setScanModal(null);
                      onJumpToChapterId(id);
                    }}
                  >
                    Jump to {scanModal.badgeLabel}
                    <ArrowRight size={15} />
                  </button>
                </>
              )}

              {scanModal.status === 'error' && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setScanModal(null)}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleConfirmScan}
                  >
                    Retry Scan
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {addSubplotModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-subplot-modal-title"
          onClick={() => {
            if (!addSubplotModal.saving) setAddSubplotModal(null);
          }}
        >
          <div className="modal-dialog modal-narrow" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleSubmitSubplot}>
              <div className="modal-header">
                <div>
                  <h2 id="add-subplot-modal-title">Add Subplot Column</h2>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={addSubplotModal.saving}
                  onClick={() => setAddSubplotModal(null)}
                  aria-label="Close add subplot dialog"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="modal-body">
                <p
                  style={{
                    fontSize: '0.92rem',
                    lineHeight: 1.6,
                    color: 'var(--ink-secondary)',
                    marginBottom: 14,
                  }}
                >
                  Add a subplot or character arc column to the Plot Grid. Once added, click any{' '}
                  <strong>—</strong> cell in that column to scan a chapter for events in that
                  thread.
                </p>

                <div className="field-group">
                  <label className="field-label" htmlFor="new-subplot-name-input">
                    Subplot Thread Name
                  </label>
                  <input
                    id="new-subplot-name-input"
                    className="field-input"
                    type="text"
                    placeholder="e.g., The Sworn Brotherhood, Yellow Turban Rebellion"
                    value={addSubplotModal.name}
                    onChange={(e) =>
                      setAddSubplotModal((prev) =>
                        prev ? { ...prev, name: e.target.value, error: '' } : null
                      )
                    }
                    autoFocus
                  />
                </div>

                {addSubplotModal.error && (
                  <div className="banner banner-error" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>
                    <span>{addSubplotModal.error}</span>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={addSubplotModal.saving}
                  onClick={() => setAddSubplotModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="confirm-add-subplot-btn"
                  className="btn btn-primary btn-sm"
                  disabled={addSubplotModal.saving}
                >
                  {addSubplotModal.saving ? (
                    <>
                      <Loader2 size={14} className="spin" />
                      Adding…
                    </>
                  ) : (
                    <>
                      <Plus size={14} />
                      Add Subplot
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

