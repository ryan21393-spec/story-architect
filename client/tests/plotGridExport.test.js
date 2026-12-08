import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
