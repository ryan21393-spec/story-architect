import { useMemo, useState } from 'react';
import { ArrowRight, Download, FileSpreadsheet, FileText, Grid3X3, X } from 'lucide-react';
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
}) {
  const [selectedCell, setSelectedCell] = useState(null);

  const subplotColumns = book?.rolling_state?.subplotColumns || ['Main Plot'];

  const { columns, rows } = useMemo(
    () => buildPlotGridMatrix(chapters, plotGridCells, subplotColumns),
    [chapters, plotGridCells, subplotColumns]
  );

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

  return (
    <section>
      <header className="page-header">
        <div>
          <div className="page-eyebrow">{book.title} &middot; Narrative Architecture</div>
          <h1>Plot Grid</h1>
          <p className="page-subtitle">
            Track how the <strong>Main Plot</strong> and every <strong>Running Subplot</strong>{' '}
            advance chapter by chapter. Click any cell to inspect full beat details or jump straight
            to that chapter.
          </p>
        </div>

        <div className="page-actions">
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
        <div className="plot-grid-wrapper">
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
                      <td key={cell.columnName} className="inactive-cell" aria-label="Inactive">
                        —
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
    </section>
  );
}
