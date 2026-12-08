import { getChapterDisplayInfo } from './chapterSplitter.js';

function escapeCsvField(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeMarkdownCell(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function buildPlotGridMatrix(chapters, plotGridCells, subplotColumns = []) {
  const orderedColumns = ['Main Plot'];
  const seen = new Set(['main plot']);

  for (const col of subplotColumns || []) {
    const key = String(col || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      orderedColumns.push(String(col).trim());
    }
  }

  for (const cell of plotGridCells || []) {
    const colName = cell.is_main_plot ? 'Main Plot' : String(cell.plot_column_name || '').trim();
    const key = colName.toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      orderedColumns.push(colName);
    }
  }

  const cellLookup = new Map();
  for (const cell of plotGridCells || []) {
    const colName = cell.is_main_plot ? 'Main Plot' : String(cell.plot_column_name || '').trim();
    const key = `${cell.chapter_number}::${colName.toLowerCase()}`;
    cellLookup.set(key, cell);
  }

  const rows = (chapters || []).map((chapter) => {
    const displayInfo = getChapterDisplayInfo(chapter, chapters);
    return {
      chapterNumber: chapter.chapter_number,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      displayInfo,
      status: chapter.status,
      cells: orderedColumns.map((col) => {
        const match = cellLookup.get(`${chapter.chapter_number}::${col.toLowerCase()}`);
        return {
          columnName: col,
          isMainPlot: col.toLowerCase() === 'main plot',
          summary: match?.summary || '—',
          isActive: Boolean(match?.summary),
          rawCell: match || null,
        };
      }),
    };
  });

  return { columns: orderedColumns, rows };
}

export function plotGridToCsv(chapters, plotGridCells, subplotColumns = []) {
  const { columns, rows } = buildPlotGridMatrix(chapters, plotGridCells, subplotColumns);
  const header = ['Chapter', ...columns].map(escapeCsvField).join(',');
  const lines = rows.map((row) => {
    const chapterLabel = row.displayInfo.dropdownLabel;
    return [chapterLabel, ...row.cells.map((c) => c.summary)].map(escapeCsvField).join(',');
  });
  return [header, ...lines].join('\n');
}

export function plotGridToMarkdown(bookTitle, chapters, plotGridCells, subplotColumns = []) {
  const { columns, rows } = buildPlotGridMatrix(chapters, plotGridCells, subplotColumns);
  const titleLine = `# ${bookTitle || 'Story Architect'} — Plot Grid\n\n`;
  const headerRow = `| Chapter | ${columns.map(escapeMarkdownCell).join(' | ')} |`;
  const dividerRow = `| --- | ${columns.map(() => '---').join(' | ')} |`;
  const bodyRows = rows.map((row) => {
    const chapterLabel = escapeMarkdownCell(row.displayInfo.dropdownLabel);
    const cellValues = row.cells.map((c) => escapeMarkdownCell(c.summary));
    return `| ${chapterLabel} | ${cellValues.join(' | ')} |`;
  });
  return `${titleLine}${[headerRow, dividerRow, ...bodyRows].join('\n')}\n`;
}

export function triggerTextDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
