import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMiniPlotGridMatrix,
  buildPlotGridMatrix,
  plotGridToCsv,
  plotGridToMarkdown,
} from '../src/utils/plotGridExport.js';

const sampleChapters = [
  { id: 'c1', chapter_number: 1, title: 'The Arrival', status: 'completed' },
  { id: 'c2', chapter_number: 2, title: 'The Ballroom', status: 'completed' },
];

const sampleCells = [
  {
    chapter_number: 1,
    plot_column_name: 'Main Plot',
    is_main_plot: true,
    summary: 'Bingley leases Netherfield, sparking "great" excitement.',
  },
  {
    chapter_number: 2,
    plot_column_name: 'Main Plot',
    is_main_plot: true,
    summary: 'Darcy snubs Elizabeth | tension escalates.',
  },
  {
    chapter_number: 2,
    plot_column_name: 'Jane & Bingley Romance',
    is_main_plot: false,
    summary: 'Bingley dances twice with Jane.',
  },
];

test('buildPlotGridMatrix marks inactive cells with em-dash and places Main Plot first', () => {
  const { columns, rows } = buildPlotGridMatrix(sampleChapters, sampleCells, [
    'Jane & Bingley Romance',
    'Main Plot',
  ]);

  assert.deepEqual(columns, ['Main Plot', 'Jane & Bingley Romance']);
  assert.equal(rows[0].cells[0].isActive, true);
  assert.equal(rows[0].cells[1].isActive, false);
  assert.equal(rows[0].cells[1].summary, '—');
});

test('plotGridToCsv escapes commas and quotes properly', () => {
  const csv = plotGridToCsv(sampleChapters, sampleCells, ['Main Plot', 'Jane & Bingley Romance']);
  assert.ok(csv.includes('Chapter,Main Plot,Jane & Bingley Romance'));
  assert.ok(csv.includes('"Bingley leases Netherfield, sparking ""great"" excitement."'));
  assert.ok(csv.includes(',—'));
});

test('plotGridToMarkdown escapes pipes and produces valid GFM table', () => {
  const md = plotGridToMarkdown(
    'Pride and Prejudice',
    sampleChapters,
    sampleCells,
    ['Main Plot', 'Jane & Bingley Romance']
  );
  assert.ok(md.startsWith('# Pride and Prejudice — Plot Grid'));
  assert.ok(md.includes('| Chapter | Main Plot | Jane & Bingley Romance |'));
  assert.ok(md.includes('Darcy snubs Elizabeth \\| tension escalates.'));
});

test('buildMiniPlotGridMatrix keeps only columns updated in current chapter and rows up through current chapter', () => {
  const chs = [
    { id: 'c1', chapter_number: 1, title: 'Peach Garden', status: 'completed' },
    { id: 'c2', chapter_number: 2, title: 'Court Intrigue', status: 'completed' },
    { id: 'c3', chapter_number: 3, title: 'Yellow Turbans', status: 'completed' },
    { id: 'c4', chapter_number: 4, title: 'Dong Zhuo Arrives', status: 'completed' },
  ];
  const cells = [
    { chapter_number: 1, plot_column_name: 'Main Plot', is_main_plot: true, summary: 'Oath sworn.' },
    { chapter_number: 1, plot_column_name: 'The Sworn Brotherhood', is_main_plot: false, summary: 'Three brothers unite.' },
    { chapter_number: 2, plot_column_name: 'Main Plot', is_main_plot: true, summary: 'Eunuch intrigue deepens.' },
    { chapter_number: 2, plot_column_name: 'Imperial Court', is_main_plot: false, summary: 'Court factions clash.' },
    { chapter_number: 3, plot_column_name: 'Main Plot', is_main_plot: true, summary: 'Rebels routed.' },
    { chapter_number: 3, plot_column_name: 'The Sworn Brotherhood', is_main_plot: false, summary: 'Brothers fight side by side.' },
    // Future Chapter 4 should NEVER appear in Chapter 3's Mini Plot Grid
    { chapter_number: 4, plot_column_name: 'Main Plot', is_main_plot: true, summary: 'Future spoiler beat.' },
    { chapter_number: 4, plot_column_name: 'The Sworn Brotherhood', is_main_plot: false, summary: 'Future brotherhood beat.' },
  ];

  const miniCh3 = buildMiniPlotGridMatrix(chs, cells, chs[2]);

  // Chapter 3 updated Main Plot and The Sworn Brotherhood, NOT Imperial Court
  assert.deepEqual(miniCh3.columns, ['Main Plot', 'The Sworn Brotherhood']);
  // Only rows 1, 2, 3 are included (Chapter 4 excluded)
  assert.deepEqual(
    miniCh3.rows.map((r) => r.chapterNumber),
    [1, 2, 3]
  );
  assert.equal(miniCh3.rows[0].isCurrent, false);
  assert.equal(miniCh3.rows[2].isCurrent, true);
  // Preceding row values retained accurately
  assert.equal(miniCh3.rows[0].cells[1].summary, 'Three brothers unite.');
  assert.equal(miniCh3.rows[1].cells[1].isActive, false);
  assert.equal(miniCh3.rows[1].cells[1].summary, '—');
});

