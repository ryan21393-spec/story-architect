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

export function buildMiniPlotGridMatrix(chapters, plotGridCells, currentChapter) {
  if (!currentChapter) {
    return { columns: [], rows: [] };
  }

  const targetNum = Number(currentChapter.chapter_number);
  const activeColMap = new Map();
  let hasMainPlot = false;

  const registerCol = (rawName, isMainFlag) => {
    const clean = String(rawName || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (isMainFlag || key === 'main plot') {
      hasMainPlot = true;
      return;
    }
    if (!activeColMap.has(key)) {
      activeColMap.set(key, clean);
    }
  };

  for (const cell of plotGridCells || []) {
    if (Number(cell?.chapter_number) !== targetNum) continue;
    const summary = String(cell?.summary || '').trim();
    if (!summary || summary === '—' || summary === '-') continue;
    registerCol(cell.is_main_plot ? 'Main Plot' : cell.plot_column_name, Boolean(cell.is_main_plot));
  }

  for (const beat of currentChapter?.analysis_json?.plotGridUpdates || []) {
    const summary = String(beat?.summary || '').trim();
    if (!summary || summary === '—' || summary === '-') continue;
    registerCol(beat.isMainPlot ? 'Main Plot' : beat.plotColumnName, Boolean(beat.isMainPlot));
  }

  const columns = [
    ...(hasMainPlot ? ['Main Plot'] : []),
    ...Array.from(activeColMap.values()),
  ];

  if (columns.length === 0) {
    return { columns: [], rows: [] };
  }

  const cellLookup = new Map();
  // Seed from chapter analysis_json first, then prefer canonical plotGridCells rows
  for (const ch of chapters || []) {
    const num = Number(ch?.chapter_number);
    if (!Number.isFinite(num) || num > targetNum) continue;
    for (const beat of ch?.analysis_json?.plotGridUpdates || []) {
      const colName = beat?.isMainPlot ? 'Main Plot' : String(beat?.plotColumnName || '').trim();
      const summary = String(beat?.summary || '').trim();
      if (!colName || !summary || summary === '—') continue;
      cellLookup.set(`${num}::${colName.toLowerCase()}`, {
        chapter_number: num,
        plot_column_name: colName,
        is_main_plot: Boolean(beat?.isMainPlot) || colName.toLowerCase() === 'main plot',
        summary,
      });
    }
  }

  for (const cell of plotGridCells || []) {
    const num = Number(cell?.chapter_number);
    if (!Number.isFinite(num) || num > targetNum) continue;
    const colName = cell.is_main_plot ? 'Main Plot' : String(cell.plot_column_name || '').trim();
    const summary = String(cell?.summary || '').trim();
    if (!colName || !summary || summary === '—') continue;
    cellLookup.set(`${num}::${colName.toLowerCase()}`, cell);
  }

  const precedingAndCurrentChapters = [...(chapters || [])]
    .filter((ch) => Number(ch.chapter_number) <= targetNum)
    .sort((a, b) => Number(a.chapter_number) - Number(b.chapter_number));

  const rows = precedingAndCurrentChapters.map((ch) => {
    const displayInfo = getChapterDisplayInfo(ch, chapters);
    return {
      chapterNumber: ch.chapter_number,
      chapterId: ch.id,
      chapterTitle: ch.title,
      displayInfo,
      status: ch.status,
      isCurrent: Number(ch.chapter_number) === targetNum,
      cells: columns.map((col) => {
        const match = cellLookup.get(`${ch.chapter_number}::${col.toLowerCase()}`);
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

  return { columns, rows };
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
