import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Grid3X3,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { buildMiniPlotGridMatrix } from '../utils/plotGridExport.js';
import { getChapterDisplayInfo } from '../utils/chapterSplitter.js';

export function MiniPlotGridModal({
  bookTitle,
  chapters,
  chapter,
  plotGridCells,
  onClose,
  onSelectChapter,
  onJumpToFullPlotGrid,
  onScanPlotCell,
}) {
  const [selectedCell, setSelectedCell] = useState(null);
  const [pendingScan, setPendingScan] = useState(null); // { chapterId, badgeLabel, columnName, isMainPlot, status, rationale, error }
  const gridWrapperRef = useRef(null);
  const [scrollState, setScrollState] = useState({
    hasHorizontalOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const { columns, rows } = useMemo(
    () => buildMiniPlotGridMatrix(chapters, plotGridCells, chapter),
    [chapters, plotGridCells, chapter]
  );

  const displayInfo = useMemo(
    () => (chapter ? getChapterDisplayInfo(chapter, chapters) : null),
    [chapter, chapters]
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

  const handleConfirmScan = async () => {
    if (!pendingScan || !onScanPlotCell || pendingScan.status === 'scanning') return;
    const target = pendingScan;
    setPendingScan((prev) => (prev ? { ...prev, status: 'scanning', error: '', rationale: '' } : null));

    try {
      const result = await onScanPlotCell({
        chapterId: target.chapterId,
        plotColumnName: target.columnName,
      });

      if (result?.found && result?.summary) {
        setPendingScan(null);
        setSelectedCell({
          badgeLabel: target.badgeLabel,
          dropdownLabel: target.dropdownLabel,
          columnName: result.cell?.plot_column_name || target.columnName,
          isMainPlot: target.isMainPlot,
          summary: result.summary,
          chapterId: target.chapterId,
        });
      } else {
        setPendingScan((prev) =>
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
      setPendingScan((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              error: err?.message || 'Could not scan chapter for this thread.',
            }
          : null
      );
    }
  };

  if (!chapter) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mini-plot-grid-title"
      onClick={onClose}
    >
      <div className="modal-dialog modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
              <span className="badge badge-main-plot">
                Up Through {displayInfo?.badgeLabel || `Ch. ${chapter.chapter_number}`}
              </span>
              <span className="badge badge-neutral">
                {columns.length} {columns.length === 1 ? 'Thread' : 'Threads'} Updated Here
              </span>
              <span className="badge badge-reused">
                {rows.length} {rows.length === 1 ? 'Chapter' : 'Chapters'} Shown &middot; Spoiler-Free
              </span>
            </div>
            <h2 id="mini-plot-grid-title">
              Mini Plot Grid &mdash; {displayInfo?.dropdownLabel || chapter.title}
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginTop: 4 }}>
              {bookTitle} &middot; Showing only threads active in {displayInfo?.badgeLabel} and
              chapters up to this point.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close Mini Plot Grid"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body" style={{ paddingTop: 14 }}>
          {columns.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 18px' }}>
              <div className="empty-state-icon">
                <Grid3X3 size={24} />
              </div>
              <h3>No plot threads updated in this chapter</h3>
              <p>
                Analyze this chapter or scan a thread from the full Plot Grid to populate threads
                for {displayInfo?.badgeLabel}.
              </p>
            </div>
          ) : (
            <>
              {scrollState.hasHorizontalOverflow && (
                <div className="plot-grid-toolbar" style={{ marginBottom: 8 }}>
                  <div className="plot-grid-stats">
                    <span>Scroll sideways to view all {columns.length} threads</span>
                  </div>
                  <div className="plot-grid-scroll-controls">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => scrollHorizontally(-300)}
                      disabled={!scrollState.canScrollLeft}
                    >
                      <ChevronLeft size={15} />
                      Left
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => scrollHorizontally(300)}
                      disabled={!scrollState.canScrollRight}
                    >
                      Right
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}

              <div
                ref={gridWrapperRef}
                className="plot-grid-wrapper mini-plot-grid-wrapper"
                onScroll={updateScrollState}
              >
                <table className="plot-grid-table">
                  <thead>
                    <tr>
                      <th className="chapter-col-head">Chapter</th>
                      {columns.map((col, idx) => (
                        <th
                          key={col}
                          className={
                            idx === 0 || col.toLowerCase() === 'main plot' ? 'main-plot-col' : ''
                          }
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.chapterId}
                        className={row.isCurrent ? 'mini-plot-current-row' : ''}
                      >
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
                            onClick={() => {
                              onSelectChapter(row.chapterId);
                              onClose();
                            }}
                            title={`Jump to ${row.chapterTitle}`}
                          >
                            <div
                              className="chapter-num-mono"
                              style={{
                                marginBottom: 2,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <span>{row.displayInfo.badgeLabel}</span>
                              {row.isCurrent && (
                                <span
                                  className="badge badge-main-plot"
                                  style={{ fontSize: '0.62rem', padding: '1px 6px' }}
                                >
                                  Current
                                </span>
                              )}
                            </div>
                            <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.94rem' }}>
                              {row.chapterTitle}
                            </div>
                          </button>
                        </td>

                        {row.cells.map((cell) =>
                          cell.isActive ? (
                            <td
                              key={cell.columnName}
                              className="active-cell"
                              onClick={() => {
                                setPendingScan(null);
                                setSelectedCell({
                                  chapterId: row.chapterId,
                                  badgeLabel: row.displayInfo.badgeLabel,
                                  dropdownLabel: row.displayInfo.dropdownLabel,
                                  columnName: cell.columnName,
                                  isMainPlot: cell.isMainPlot,
                                  summary: cell.summary,
                                });
                              }}
                            >
                              <button type="button" className="plot-grid-cell-btn">
                                {cell.summary}
                              </button>
                            </td>
                          ) : (
                            <td
                              key={cell.columnName}
                              className="inactive-cell"
                              onClick={() => {
                                if (!onScanPlotCell) return;
                                setSelectedCell(null);
                                setPendingScan({
                                  chapterId: row.chapterId,
                                  badgeLabel: row.displayInfo.badgeLabel,
                                  dropdownLabel: row.displayInfo.dropdownLabel,
                                  columnName: cell.columnName,
                                  isMainPlot: cell.isMainPlot,
                                  status: 'confirm',
                                  rationale: '',
                                  error: '',
                                });
                              }}
                            >
                              <button
                                type="button"
                                className="plot-grid-empty-btn"
                                title={
                                  onScanPlotCell
                                    ? `Scan ${row.displayInfo.badgeLabel} for "${cell.columnName}"`
                                    : 'No update in this chapter'
                                }
                              >
                                <span className="dash-label">—</span>
                                {onScanPlotCell && (
                                  <span className="scan-hint-label">
                                    <Search size={12} />
                                    Scan
                                  </span>
                                )}
                              </button>
                            </td>
                          )
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedCell && (
                <div className="mini-plot-detail-panel">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          selectedCell.isMainPlot ? 'badge-main-plot' : 'badge-neutral'
                        }`}
                      >
                        {selectedCell.columnName}
                      </span>
                      <strong style={{ fontSize: '0.9rem', color: 'var(--ink-primary)' }}>
                        {selectedCell.dropdownLabel}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setSelectedCell(null)}
                      aria-label="Dismiss beat detail"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <p style={{ fontSize: '0.94rem', lineHeight: 1.65, color: 'var(--ink-secondary)' }}>
                    {selectedCell.summary}
                  </p>
                </div>
              )}

              {pendingScan && (
                <div className="mini-plot-detail-panel">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          pendingScan.isMainPlot ? 'badge-main-plot' : 'badge-neutral'
                        }`}
                      >
                        {pendingScan.columnName}
                      </span>
                      <strong style={{ fontSize: '0.9rem', color: 'var(--ink-primary)' }}>
                        {pendingScan.dropdownLabel}
                      </strong>
                    </div>
                    {pendingScan.status !== 'scanning' && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setPendingScan(null)}
                        aria-label="Cancel scan"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>

                  {pendingScan.status === 'confirm' && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)', flex: '1 1 260px' }}>
                        Nothing recorded under <strong>“{pendingScan.columnName}”</strong> in{' '}
                        <strong>{pendingScan.badgeLabel}</strong>. Scan this chapter for updates?
                      </p>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleConfirmScan}
                      >
                        <Search size={14} />
                        Scan {pendingScan.badgeLabel}
                      </button>
                    </div>
                  )}

                  {pendingScan.status === 'scanning' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.9rem' }}>
                      <Loader2 size={16} className="spin" style={{ color: 'var(--accent-primary)' }} />
                      <span>
                        Scanning {pendingScan.badgeLabel} for “{pendingScan.columnName}”…
                      </span>
                    </div>
                  )}

                  {pendingScan.status === 'not-found' && (
                    <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                      <strong>No activity found:</strong> {pendingScan.rationale}
                    </p>
                  )}

                  {pendingScan.status === 'error' && (
                    <p style={{ fontSize: '0.9rem', color: 'var(--accent-danger)' }}>
                      {pendingScan.error}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
          {onJumpToFullPlotGrid && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                onClose();
                onJumpToFullPlotGrid();
              }}
            >
              <Compass size={14} />
              Open Full Plot Grid
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
