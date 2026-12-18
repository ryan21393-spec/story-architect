import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import sharp from 'sharp';
import express from 'express';
import { createApp } from '../app.js';
import { createWorkshopRouter } from '../routes/workshop.js';

/**
 * Lightweight in-memory Supabase query mock supporting the subset of
 * PostgREST operations used by Story Architect routes.
 */
function createMockSupabaseService() {
  const tables = {
    books: [],
    chapters: [],
    entities: [],
    plot_grid_cells: [],
    workshop_notes: [],
  };
  const uploadedAssets = [];

  function matchFilters(row, filters) {
    return filters.every((f) => {
      if (f.op === 'eq') return row[f.col] === f.val;
      if (f.op === 'in') return f.val.includes(row[f.col]);
      if (f.op === 'ilike') {
        return String(row[f.col] || '').toLowerCase() === String(f.val || '').toLowerCase();
      }
      return true;
    });
  }

  function makeBuilder(tableName) {
    const state = {
      action: 'select',
      filters: [],
      payload: null,
      orders: [],
      rangeFrom: null,
      rangeTo: null,
      single: false,
    };

    const builder = {
      select() {
        if (state.action === 'select') state.action = 'select';
        return builder;
      },
      insert(rows) {
        state.action = 'insert';
        state.payload = Array.isArray(rows) ? rows : [rows];
        return builder;
      },
      update(values) {
        state.action = 'update';
        state.payload = values;
        return builder;
      },
      delete() {
        state.action = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push({ op: 'eq', col, val });
        return builder;
      },
      in(col, val) {
        state.filters.push({ op: 'in', col, val });
        return builder;
      },
      ilike(col, val) {
        state.filters.push({ op: 'ilike', col, val });
        return builder;
      },
      order(col, opts = {}) {
        state.orders.push({ col, ascending: opts.ascending !== false });
        return builder;
      },
      range(from, to) {
        state.rangeFrom = from;
        state.rangeTo = to;
        return builder;
      },
      single() {
        state.single = true;
        return builder;
      },
      then(resolve, reject) {
        try {
          const store = tables[tableName];
          let resultData = null;

          if (state.action === 'insert') {
            if (tableName === 'entities') {
              for (const item of state.payload) {
                const dup = store.find(
                  (r) =>
                    r.book_id === item.book_id &&
                    r.entity_type === item.entity_type &&
                    String(r.name || '').toLowerCase() === String(item.name || '').toLowerCase()
                );
                if (dup) {
                  resolve({
                    data: null,
                    error: {
                      code: '23505',
                      message:
                        'duplicate key value violates unique constraint "idx_story_architect_entities_canonical"',
                    },
                  });
                  return;
                }
              }
            }
            const created = state.payload.map((item) => ({
              id: item.id || crypto.randomUUID(),
              created_at: new Date().toISOString(),
              ...item,
            }));
            store.push(...created);
            resultData = created;
          } else if (state.action === 'update') {
            const matched = [];
            for (const row of store) {
              if (matchFilters(row, state.filters)) {
                const candidate = { ...row, ...state.payload };
                if (tableName === 'chapters' && state.payload.chapter_number !== undefined) {
                  const dupChap = store.find(
                    (other) =>
                      other.id !== row.id &&
                      other.book_id === candidate.book_id &&
                      Number(other.chapter_number) === Number(candidate.chapter_number)
                  );
                  if (dupChap) {
                    resolve({
                      data: null,
                      error: {
                        code: '23505',
                        message:
                          'duplicate key value violates unique constraint "idx_story_architect_chapters_book_num"',
                      },
                    });
                    return;
                  }
                }
                Object.assign(row, state.payload);
                matched.push({ ...row });
              }
            }
            resultData = matched;
          } else if (state.action === 'delete') {
            const kept = [];
            const removed = [];
            for (const row of store) {
              if (matchFilters(row, state.filters)) {
                removed.push(row);
              } else {
                kept.push(row);
              }
            }
            tables[tableName] = kept;
            // Cascade delete when deleting a book
            if (tableName === 'books') {
              const ids = new Set(removed.map((r) => r.id));
              tables.chapters = tables.chapters.filter((c) => !ids.has(c.book_id));
              tables.entities = tables.entities.filter((e) => !ids.has(e.book_id));
              tables.plot_grid_cells = tables.plot_grid_cells.filter((p) => !ids.has(p.book_id));
              tables.workshop_notes = tables.workshop_notes.filter((n) => !ids.has(n.book_id));
            }
            resultData = removed;
          } else {
            resultData = store
              .filter((row) => matchFilters(row, state.filters))
              .map((row) => ({ ...row }));
          }

          if (state.orders.length > 0 && Array.isArray(resultData)) {
            resultData.sort((a, b) => {
              for (const { col, ascending } of state.orders) {
                const av = a[col];
                const bv = b[col];
                if (av === bv) continue;
                const cmp = av < bv ? -1 : 1;
                return ascending ? cmp : -cmp;
              }
              return 0;
            });
          }

          if (state.action === 'select' && Array.isArray(resultData) && !state.single) {
            if (state.rangeFrom !== null && state.rangeTo !== null) {
              resultData = resultData.slice(state.rangeFrom, state.rangeTo + 1);
            } else if (resultData.length > 1000) {
              // Simulate Supabase PostgREST default 1,000-row limit when .range() is omitted
              resultData = resultData.slice(0, 1000);
            }
          }

          if (state.single) {
            if (!resultData || resultData.length === 0) {
              resolve({ data: null, error: { code: 'PGRST116', message: 'Not found' } });
              return;
            }
            resolve({ data: resultData[0], error: null });
            return;
          }

          resolve({ data: resultData, error: null });
        } catch (err) {
          reject(err);
        }
      },
    };

    return builder;
  }

  const client = {
    from: (tableName) => makeBuilder(tableName),
  };

  return {
    configured: true,
    schema: 'story_architect',
    bucketName: 'story-assets',
    client,
    tables,
    uploadedAssets,
    requireClient: () => client,
    async uploadWebpAsset({ bookId, assetKey, webpBuffer }) {
      uploadedAssets.push({ bookId, assetKey, bytes: webpBuffer.length, buffer: webpBuffer });
      return {
        path: `${bookId}/${assetKey}.webp`,
        publicUrl: `https://mock.supabase.co/storage/v1/object/public/story-assets/${bookId}/${assetKey}.webp?v=1`,
      };
    },
    async deleteBookAssets() {},
  };
}

function createMockGeminiService() {
  return {
    configured: true,
    textModel: 'gemini-3.5-flash-lite',
    imageModel: 'gemini-3.1-flash-lite-image',
    async analyzeChapter({ chapterNumber }) {
      return {
        summaryAndSetting: {
          chapterSummary: `Summary for chapter ${chapterNumber}.`,
          timePeriod: 'Autumn evening',
          atmosphere: 'Mysterious',
          backdrop: 'An old lighthouse',
          visualPrompt: 'Stormy coastal lighthouse at dusk',
        },
        plotAndConflict: {
          keyEvents: [`Event in chapter ${chapterNumber}`],
          centralConflict: 'The lantern fails during a gale.',
          visualPrompt: 'Keeper climbing spiral stairs with oil lamp',
        },
        characters: [
          {
            canonicalName: 'Clara Vance',
            isNew: true,
            nameEtymologyAndMeaning: 'Latin Clara meaning bright, clear.',
            traitsAndCharacteristics: ['Steady', 'Resourceful'],
            chapterSynopsis: `Clara investigates the signal in chapter ${chapterNumber}.`,
            visualPrompt: 'Portrait of a steadfast maritime keeper in wool coat',
          },
        ],
        importantLocations: [
          {
            name: 'Ashpoint Lighthouse',
            significance: 'Beacon guarding the jagged reef.',
            visualPrompt: 'Weathered granite lighthouse tower',
          },
        ],
        importantItems: [
          {
            name: 'Brass Chronometer',
            functionAndSignificance: 'Keeps the timing of the coded flashes.',
            visualPrompt: 'Antique tarnished brass marine chronometer',
          },
        ],
        runningThemes: [
          {
            theme: 'Vigilance Against Isolation',
            chapterDevelopment: 'Duty sustains Clara through the storm.',
          },
        ],
        plotGridUpdates: [
          {
            plotColumnName: 'Main Plot',
            isMainPlot: true,
            summary: `Lighthouse mystery advances in chapter ${chapterNumber}.`,
          },
          {
            plotColumnName: 'Coded Signals',
            isMainPlot: false,
            summary: `A strange rhythm blinks from the horizon in chapter ${chapterNumber}.`,
          },
        ],
      };
    },
    async scanChapterForPlotThread({ chapterNumber, plotColumnName }) {
      if (plotColumnName === 'The Sworn Brotherhood' && chapterNumber === 1) {
        return {
          hasActivity: true,
          summary: 'Three allies swear an oath of brotherhood beneath the peach blossoms.',
          rationale: 'The Peach Garden Oath in Chapter 1 launches this subplot.',
        };
      }
      return {
        hasActivity: false,
        summary: '',
        rationale: `Nothing related to "${plotColumnName}" occurred in Chapter ${chapterNumber}.`,
      };
    },
    workshopCalls: [],
    async generateWorkshopArchitecture(params) {
      this.workshopCalls.push(params);
      if (params.persona === 'chuck') {
        const winnerName = params.winnerCharacter?.name || 'Hero';
        const opponentName = params.opponentCharacter?.name || 'Challenger';
        return {
          markdown: [
            `### 1. Book Coaching`,
            `Anchor ${winnerName} vs ${opponentName} in emotional stakes.`,
            ``,
            `### 2. Special powers`,
            `- **Opponent Power 1:** Derived from ${params.opponentCustomPowers || 'lore'}`,
            `- **Opponent Power 2:** Kinetic shockwave`,
            `- **Opponent Power 3:** Shadow step`,
            `- **Opponent Power 4:** Iron ward`,
            `- **Opponent Power 5:** Tempest strike`,
            `- **Opponent Power 6:** Void echo`,
            ``,
            `### 3. Sensory Research`,
            `Salt spray, ozone, and splintering timber.`,
            ``,
            `### 4. Deep Interiority`,
            `- Internal Monologue: Calculating the opening.`,
            `- Emotional Shift: Tense vigilance to grim resolve.`,
            `- Physicality: White knuckles, ragged breath, copper taste.`,
            ``,
            `### 5. Battle beats`,
            `1. Opening feint`,
          ].join('\n'),
        };
      }
      return {
        markdown: [
          `### 1. Book Coaching`,
          `This ${params.actionType} scene shifts the power dynamic in ${params.bookTitle}.`,
          ``,
          `### 2. Scene Beats`,
          `- Establish the immediate threat.`,
          `- Escalate the stakes.`,
          ``,
          `### 3. Sensory Research`,
          `Cold stone, wet wool, and distant bell tolling.`,
          ``,
          `### 4. Deep Interiority`,
          `- Internal Monologue: Doubting the envoy's motive.`,
          `- Emotional Shift: Guarded skepticism to decisive resolve.`,
          `- Physicality: Tight jaw, steady posture.`,
        ].join('\n'),
      };
    },
    async generateImage() {
      return sharp({
        create: {
          width: 1400,
          height: 1000,
          channels: 4,
          background: { r: 43, g: 91, b: 78, alpha: 1 },
        },
      })
        .png()
        .toBuffer();
    },
  };
}

async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('End-to-end API flow: create book -> analyze chapters sequentially -> generate & upload WebP image', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      imageGenPassword: 'test-image-secret',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.schema, 'story_architect');
    assert.equal(health.bucket, 'story-assets');

    // 2. Create book with 2 chapters
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'The Ashpoint Signal',
        author: 'A. Mariner',
        chapters: [
          { title: 'Chapter 1: First Flash', raw_text: 'Rain lashed the lantern glass.' },
          { title: 'Chapter 2: The Logbook', raw_text: 'Morning revealed footprints on the quay.' },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.chapters.length, 2);
    const bookId = created.book.id;

    // 3. Analyze Chapter 1
    const ch1Res = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: created.chapters[0].id }),
    });
    assert.equal(ch1Res.status, 200);
    const ch1Data = await ch1Res.json();
    assert.equal(ch1Data.chapter.status, 'completed');
    assert.equal(ch1Data.chapter.analysis_json.characters[0].isNew, true);
    assert.ok(ch1Data.entities.some((e) => e.entity_type === 'character' && e.name === 'Clara Vance'));
    assert.ok(ch1Data.entities.some((e) => e.entity_type === 'setting'));
    assert.ok(ch1Data.entities.some((e) => e.entity_type === 'plot_scene'));
    assert.equal(ch1Data.plotGridCells.length, 2);

    // 4. Generate AI image for Clara Vance (verifies real sharp WebP compression <= 1024px)
    const claraEntity = ch1Data.entities.find(
      (e) => e.entity_type === 'character' && e.name === 'Clara Vance'
    );
    const genRes = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'test-image-secret',
      },
      body: JSON.stringify({ entityId: claraEntity.id }),
    });
    assert.equal(genRes.status, 200);
    const genData = await genRes.json();
    assert.equal(genData.image.format, 'webp');
    assert.ok(genData.image.width <= 1024);
    assert.equal(genData.entity.is_custom_image, false);
    assert.ok(genData.entity.image_url.includes('story-assets'));

    // 5. Analyze Chapter 2 — Clara must have isNew=false AND keep her generated portrait
    const ch2Res = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: created.chapters[1].id }),
    });
    assert.equal(ch2Res.status, 200);
    const ch2Data = await ch2Res.json();
    assert.equal(ch2Data.chapter.analysis_json.characters[0].isNew, false);
    const claraAfterCh2 = ch2Data.entities.find((e) => e.id === claraEntity.id);
    assert.equal(claraAfterCh2.image_url, genData.entity.image_url);

    // 6. Upload custom PNG artwork via /api/upload-image -> compressed to WebP & is_custom_image=true
    const customPng = await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 180, g: 130, b: 50 },
      },
    })
      .png()
      .toBuffer();

    const form = new FormData();
    form.append('entityId', claraEntity.id);
    form.append('image', new Blob([customPng], { type: 'image/png' }), 'custom-portrait.png');

    const uploadRes = await fetch(`${baseUrl}/api/upload-image`, {
      method: 'POST',
      body: form,
    });
    assert.equal(uploadRes.status, 200);
    const uploadData = await uploadRes.json();
    assert.equal(uploadData.image.format, 'webp');
    assert.equal(uploadData.image.width, 1024);
    assert.equal(uploadData.entity.is_custom_image, true);

    // 7. Bookshelf lists the saved book with accurate stats
    const listRes = await fetch(`${baseUrl}/api/books`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.books.length, 1);
    assert.equal(listData.books[0].stats.completedChapters, 2);
    assert.equal(listData.books[0].stats.totalChapters, 2);

    // 8. Rename Chapter 1 to Prologue via PATCH /api/books/:bookId/chapters/:chapterId
    const renameRes = await fetch(
      `${baseUrl}/api/books/${bookId}/chapters/${created.chapters[0].id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Prologue' }),
      }
    );
    assert.equal(renameRes.status, 200);
    const renameData = await renameRes.json();
    assert.equal(renameData.chapter.title, 'Prologue');

    // 9. Append two new chapters via POST /api/books/:bookId/chapters
    const appendRes = await fetch(`${baseUrl}/api/books/${bookId}/chapters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chapters: [
          { title: 'Chapter 2: The Reef', raw_text: 'A lantern bobbed in the surf.' },
          { title: 'Chapter 3: The Wreck', raw_text: 'Timbers creaked beneath the fog.' },
        ],
      }),
    });
    assert.equal(appendRes.status, 201);
    const appendData = await appendRes.json();
    assert.equal(appendData.chapters.length, 2);
    assert.equal(appendData.chapters[0].chapter_number, 3);
    assert.equal(appendData.chapters[0].title, 'Chapter 2: The Reef');
    assert.equal(appendData.chapters[0].status, 'pending');

    // 10. Delete single chapter via DELETE /api/books/:bookId/chapters/:chapterId
    const delOneRes = await fetch(
      `${baseUrl}/api/books/${bookId}/chapters/${appendData.chapters[0].id}`,
      { method: 'DELETE' }
    );
    assert.equal(delOneRes.status, 200);

    // 11. Bulk-clear remaining pending chapters via DELETE /api/books/:bookId/chapters?status=pending
    const delPendingRes = await fetch(`${baseUrl}/api/books/${bookId}/chapters?status=pending`, {
      method: 'DELETE',
    });
    assert.equal(delPendingRes.status, 200);
    const delPendingData = await delPendingRes.json();
    assert.equal(delPendingData.deletedCount, 1);
    assert.equal(delPendingData.chapters.length, 2);
  });
});

test('POST /api/analyze-chapter/plot-cell scans a single chapter for a subplot and updates plot_grid_cells when found', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Three Kingdoms Sample',
        author: 'Luo Guanzhong',
        chapters: [
          { title: 'Chapter 1: Peach Garden', raw_text: 'They swore an oath beneath peach blossoms.' },
          { title: 'Chapter 2: Court', raw_text: 'Ministers debated in the capital.' },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const bookId = created.book.id;
    const ch1Id = created.chapters[0].id;
    const ch2Id = created.chapters[1].id;

    // Initial analysis populates Main Plot + Coded Signals
    await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: ch1Id }),
    });

    // Scan Chapter 1 for "The Sworn Brotherhood" -> found=true
    const foundRes = await fetch(`${baseUrl}/api/analyze-chapter/plot-cell`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId,
        chapterId: ch1Id,
        plotColumnName: 'The Sworn Brotherhood',
      }),
    });
    assert.equal(foundRes.status, 200);
    const foundData = await foundRes.json();
    assert.equal(foundData.found, true);
    assert.match(foundData.summary, /oath of brotherhood/i);
    assert.ok(
      foundData.plotGridCells.some(
        (c) => c.chapter_number === 1 && c.plot_column_name === 'The Sworn Brotherhood'
      )
    );
    assert.ok(foundData.rollingState.subplotColumns.includes('The Sworn Brotherhood'));
    assert.ok(
      foundData.chapter.analysis_json.plotGridUpdates.some(
        (u) => u.plotColumnName === 'The Sworn Brotherhood'
      )
    );

    // Scan Chapter 2 for "The Sworn Brotherhood" -> found=false (leaves plot_grid_cells unchanged)
    const countBefore = foundData.plotGridCells.length;
    const notFoundRes = await fetch(`${baseUrl}/api/analyze-chapter/plot-cell`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId,
        chapterId: ch2Id,
        plotColumnName: 'The Sworn Brotherhood',
      }),
    });
    assert.equal(notFoundRes.status, 200);
    const notFoundData = await notFoundRes.json();
    assert.equal(notFoundData.found, false);
    assert.equal(notFoundData.cell, null);
    assert.equal(notFoundData.plotGridCells.length, countBefore);
    assert.match(notFoundData.rationale, /Nothing related/i);

    // Add custom subplot column via PATCH /api/books/:bookId
    const addColRes = await fetch(`${baseUrl}/api/books/${bookId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ addSubplotColumn: 'Yellow Turban Rebellion' }),
    });
    assert.equal(addColRes.status, 200);
    const addColData = await addColRes.json();
    assert.ok(addColData.book.rolling_state.subplotColumns.includes('Yellow Turban Rebellion'));
  });
});

test('PATCH /api/entities/:entityId/image-lock blocks regeneration/upload while locked and preserves lock across chapter re-analysis', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      imageGenPassword: 'test-image-secret',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Lock Test Novel',
        author: 'A. Author',
        chapters: [{ title: 'Chapter 1', raw_text: 'Clara kept watch at the lighthouse.' }],
      }),
    });
    const created = await createRes.json();
    const bookId = created.book.id;
    const ch1Id = created.chapters[0].id;

    const analyzeRes = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: ch1Id }),
    });
    const analyzed = await analyzeRes.json();
    const clara = analyzed.entities.find(
      (e) => e.entity_type === 'character' && e.name === 'Clara Vance'
    );
    assert.ok(clara);

    // Generate initial portrait
    const gen1 = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'test-image-secret',
      },
      body: JSON.stringify({ entityId: clara.id }),
    });
    assert.equal(gen1.status, 200);
    const gen1Data = await gen1.json();
    assert.ok(gen1Data.entity.image_url);

    // Lock the image
    const lockRes = await fetch(`${baseUrl}/api/entities/${clara.id}/image-lock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    });
    assert.equal(lockRes.status, 200);
    const lockData = await lockRes.json();
    assert.equal(lockData.entity.metadata_json.imageLocked, true);

    // Regeneration must be rejected with 423 Locked
    const blockedGen = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'test-image-secret',
      },
      body: JSON.stringify({ entityId: clara.id }),
    });
    assert.equal(blockedGen.status, 423);

    // Custom upload must also be rejected with 423 Locked
    const customPng = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 20, g: 40, b: 60 } },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append('entityId', clara.id);
    form.append('image', new Blob([customPng], { type: 'image/png' }), 'test.png');
    const blockedUpload = await fetch(`${baseUrl}/api/upload-image`, {
      method: 'POST',
      body: form,
    });
    assert.equal(blockedUpload.status, 423);

    // Re-analyzing chapter 1 preserves imageLocked=true
    const reanalyzeRes = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: ch1Id }),
    });
    assert.equal(reanalyzeRes.status, 200);
    const reanalyzed = await reanalyzeRes.json();
    const claraAfterReanalyze = reanalyzed.entities.find((e) => e.id === clara.id);
    assert.equal(claraAfterReanalyze.metadata_json.imageLocked, true);

    // Unlocking allows regeneration again
    const unlockRes = await fetch(`${baseUrl}/api/entities/${clara.id}/image-lock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: false }),
    });
    assert.equal(unlockRes.status, 200);
    const unlockData = await unlockRes.json();
    assert.equal(unlockData.entity.metadata_json.imageLocked, false);

    const gen2 = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'test-image-secret',
      },
      body: JSON.stringify({ entityId: clara.id }),
    });
    assert.equal(gen2.status, 200);
  });
});

test('POST /api/analyze-chapter handles >1,000 existing entities without hitting idx_story_architect_entities_canonical', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Romance of the Three Kingdoms',
        author: 'Luo Guanzhong',
        chapters: Array.from({ length: 117 }, (_, i) => ({
          title: `Chapter ${i + 1}`,
          raw_text: `Chapter ${i + 1} text content.`,
        })),
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const bookId = created.book.id;
    const ch117 = created.chapters[116];

    // Seed 1,050 entities, with Clara Vance placed past row 1,000 so unpaginated SELECT would miss her
    for (let i = 0; i < 1050; i += 1) {
      mockSupabase.tables.entities.push({
        id: `zzzz-${String(i).padStart(4, '0')}`,
        book_id: bookId,
        first_chapter_number: 1,
        entity_type: i === 1049 ? 'character' : 'item',
        name: i === 1049 ? 'Clara Vance' : `Relic ${String(i).padStart(4, '0')}`,
        metadata_json: i === 1049 ? { appearances: [1], additionalNames: [] } : {},
        visual_prompt: 'Prompt',
        image_url: null,
        is_custom_image: false,
      });
    }

    const analyzeRes = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: ch117.id }),
    });
    assert.equal(analyzeRes.status, 200);
    const analyzed = await analyzeRes.json();
    assert.equal(analyzed.chapter.status, 'completed');
    // All 1,050+ entities should be returned (not truncated at 1,000) and Clara Vance reused cleanly
    assert.ok(analyzed.entities.length > 1050);
    const clara = analyzed.entities.find(
      (e) => e.entity_type === 'character' && e.name === 'Clara Vance'
    );
    assert.ok(clara);
    assert.deepEqual(clara.metadata_json.appearances, [1, 117]);
  });
});

test('PATCH /api/books/:bookId updates book title cleanly and rejects blank titles', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'tuckeverlasting',
        chapters: [{ title: 'Prologue', raw_text: 'The first week of August hangs at the very top of the summer.' }],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();

    const emptyRes = await fetch(`${baseUrl}/api/books/${created.book.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    const renameRes = await fetch(`${baseUrl}/api/books/${created.book.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Tuck Everlasting' }),
    });
    assert.equal(renameRes.status, 200);
    const renamed = await renameRes.json();
    assert.equal(renamed.book.title, 'Tuck Everlasting');
  });
});

test('POST /api/books/:bookId/chapters with position="front" prepends chapters and shifts existing chapters, titles, entities, and plot cells', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'The Ashpoint Signal',
        chapters: [
          { title: 'Chapter 1: First Flash', raw_text: 'Rain lashed the lantern glass.' },
          { title: 'Chapter 2: The Logbook', raw_text: 'Morning revealed footprints on the quay.' },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const bookId = created.book.id;

    // Analyze existing Chapter 1 before inserting new chapters at the front
    const ch1Res = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: created.chapters[0].id }),
    });
    assert.equal(ch1Res.status, 200);

    // Prepend 2 new chapters at the front with shiftChapterTitles=true
    const prependRes = await fetch(`${baseUrl}/api/books/${bookId}/chapters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        position: 'front',
        shiftChapterTitles: true,
        chapters: [
          { title: 'Chapter 1: Before the Storm', raw_text: 'Weeks earlier in the harbor.' },
          { title: 'Chapter 2: The Warning', raw_text: 'A telegram arrived at dusk.' },
        ],
      }),
    });
    assert.equal(prependRes.status, 201);
    const prepended = await prependRes.json();
    assert.equal(prepended.position, 'front');
    assert.equal(prepended.chapters.length, 2);
    assert.deepEqual(
      prepended.allChapters.map((c) => ({ num: c.chapter_number, title: c.title })),
      [
        { num: 1, title: 'Chapter 1: Before the Storm' },
        { num: 2, title: 'Chapter 2: The Warning' },
        { num: 3, title: 'Chapter 3: First Flash' },
        { num: 4, title: 'Chapter 4: The Logbook' },
      ]
    );

    // Existing Clara Vance, Chapter 1 Setting/Plot Scene, and Plot Grid cell must now be at chapter 3
    const clara = prepended.entities.find(
      (e) => e.entity_type === 'character' && e.name === 'Clara Vance'
    );
    assert.equal(clara.first_chapter_number, 3);
    assert.deepEqual(clara.metadata_json.appearances, [3]);

    const shiftedSetting = prepended.entities.find((e) => e.entity_type === 'setting');
    assert.equal(shiftedSetting.name, 'Chapter 3 Setting');
    assert.equal(shiftedSetting.first_chapter_number, 3);
    assert.equal(shiftedSetting.metadata_json.chapterNumber, 3);

    assert.ok(prepended.plotGridCells.every((c) => c.chapter_number === 3));

    // Analyzing the newly inserted Chapter 1 must succeed without colliding on Chapter 1 Setting
    const analyzeNewCh1 = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, chapterId: prepended.chapters[0].id }),
    });
    assert.equal(analyzeNewCh1.status, 200);
    const ch1Analyzed = await analyzeNewCh1.json();
    assert.ok(ch1Analyzed.entities.some((e) => e.entity_type === 'setting' && e.name === 'Chapter 1 Setting'));
    assert.ok(ch1Analyzed.entities.some((e) => e.entity_type === 'setting' && e.name === 'Chapter 3 Setting'));
  });
});

test('Workshop Mode: mode toggle, What-If branching from chapter, Olivia/Chuck generation, and workshop_notes CRUD', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    // 1. Create a 2-chapter source book (defaults to archive mode) and analyze both chapters
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Inner Shadows',
        author: 'A. Writer',
        chapters: [
          { chapterNumber: 1, title: 'Chapter 1: The Harbour Watch', raw_text: 'Chapter 1 text.' },
          { chapterNumber: 2, title: 'Chapter 2: The Ambush', raw_text: 'Chapter 2 text.' },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const sourceBookId = created.book.id;
    assert.equal(created.book.mode, 'archive');

    for (const ch of created.chapters) {
      const analyzeRes = await fetch(`${baseUrl}/api/analyze-chapter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: sourceBookId, chapterId: ch.id }),
      });
      assert.equal(analyzeRes.status, 200);
    }

    // 2. Toggle source book mode to workshop and reject invalid modes
    const badModeRes = await fetch(`${baseUrl}/api/books/${sourceBookId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'sandbox' }),
    });
    assert.equal(badModeRes.status, 400);

    const workshopModeRes = await fetch(`${baseUrl}/api/books/${sourceBookId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'workshop' }),
    });
    assert.equal(workshopModeRes.status, 200);
    const toggled = await workshopModeRes.json();
    assert.equal(toggled.book.mode, 'workshop');

    // Toggle back to archive so canonical book remains archive
    const archiveModeRes = await fetch(`${baseUrl}/api/books/${sourceBookId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'archive' }),
    });
    assert.equal(archiveModeRes.status, 200);
    assert.equal((await archiveModeRes.json()).book.mode, 'archive');

    // 3. Fork What-If branch from Chapter 2 (preserves Chapter 1 baseline only, creates initial workshop_note)
    const forkRes = await fetch(`${baseUrl}/api/books/${sourceBookId}/fork`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        forkChapterNumber: 2,
        title: 'Inner Shadows — What-If (No Ambush)',
        whatIfPremise: 'What if Clara intercepted the coded lantern before the ambush?',
      }),
    });
    assert.equal(forkRes.status, 201);
    const forked = await forkRes.json();
    assert.equal(forked.book.mode, 'workshop');
    assert.equal(forked.book.parent_book_id, sourceBookId);
    assert.equal(forked.book.fork_chapter_number, 2);
    assert.equal(forked.chapters.length, 1);
    assert.equal(forked.chapters[0].chapter_number, 1);
    assert.equal(forked.workshopNotes.length, 1);
    assert.equal(forked.workshopNotes[0].action_type, 'what_if_branch');
    assert.match(forked.workshopNotes[0].output_markdown, /intercepted the coded lantern/);

    const forkedBookId = forked.book.id;
    const claraEntity = forked.entities.find((e) => e.entity_type === 'character');
    assert.ok(claraEntity);

    // 4. Generate Workshop outline with Olivia (obeying rolling state consistency)
    const oliviaRes = await fetch(`${baseUrl}/api/workshop/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: forkedBookId,
        chapterId: forked.chapters[0].id,
        persona: 'olivia',
        actionType: 'outline',
        userPrompt: 'Develop the dawn interrogation scene after Clara intercepts the signal.',
      }),
    });
    assert.equal(oliviaRes.status, 200);
    const oliviaData = await oliviaRes.json();
    assert.equal(oliviaData.persona, 'olivia');
    assert.match(oliviaData.outputMarkdown, /Book Coaching/);
    assert.ok(mockGemini.workshopCalls[0].rollingState.seenCharacters.length >= 1);

    // 5. Generate Fight choreography with Chuck using Winner & Opponent + custom powers
    const chuckRes = await fetch(`${baseUrl}/api/workshop/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: forkedBookId,
        chapterId: forked.chapters[0].id,
        persona: 'chuck',
        actionType: 'outline',
        winnerCharacterId: claraEntity.id,
        opponentCharacterId: claraEntity.id,
        opponentCustomPowers: 'Stormcaller sigil and brass grappling hook',
        userPrompt: 'Duel on the wet lighthouse catwalk during gale-force winds.',
      }),
    });
    assert.equal(chuckRes.status, 200);
    const chuckData = await chuckRes.json();
    assert.equal(chuckData.persona, 'chuck');
    assert.match(chuckData.outputMarkdown, /Special powers/);
    assert.match(chuckData.outputMarkdown, /Stormcaller sigil/);
    assert.equal(mockGemini.workshopCalls[1].winnerCharacter.id, claraEntity.id);

    // 6. Workshop Notes CRUD (Create -> List -> Patch -> Delete -> Verify GET book)
    const saveNoteRes = await fetch(`${baseUrl}/api/workshop/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: forkedBookId,
        chapterId: forked.chapters[0].id,
        persona: 'chuck',
        actionType: 'outline',
        title: 'Lighthouse Catwalk Duel',
        inputPayload: { userPrompt: 'Duel on the catwalk' },
        outputMarkdown: chuckData.outputMarkdown,
      }),
    });
    assert.equal(saveNoteRes.status, 201);
    const savedNote = (await saveNoteRes.json()).note;

    const listRes = await fetch(`${baseUrl}/api/workshop/notes?bookId=${forkedBookId}`);
    assert.equal(listRes.status, 200);
    assert.equal((await listRes.json()).notes.length, 2);

    const patchNoteRes = await fetch(`${baseUrl}/api/workshop/notes/${savedNote.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Lighthouse Catwalk Duel (Revised)',
        outputMarkdown: `${chuckData.outputMarkdown}\n\n- Added storm surge finish`,
      }),
    });
    assert.equal(patchNoteRes.status, 200);
    assert.equal((await patchNoteRes.json()).note.title, 'Lighthouse Catwalk Duel (Revised)');

    const deleteNoteRes = await fetch(`${baseUrl}/api/workshop/notes/${savedNote.id}`, {
      method: 'DELETE',
    });
    assert.equal(deleteNoteRes.status, 200);
    assert.equal((await deleteNoteRes.json()).deleted, true);

    const bookDetailRes = await fetch(`${baseUrl}/api/books/${forkedBookId}`);
    assert.equal(bookDetailRes.status, 200);
    const bookDetail = await bookDetailRes.json();
    assert.equal(bookDetail.workshopNotes.length, 1);

    // Source canonical book still retains both chapters completely untouched
    const sourceDetailRes = await fetch(`${baseUrl}/api/books/${sourceBookId}`);
    assert.equal(sourceDetailRes.status, 200);
    const sourceDetail = await sourceDetailRes.json();
    assert.equal(sourceDetail.chapters.length, 2);
    assert.equal(sourceDetail.workshopNotes.length, 0);
  });
});

test('POST /api/workshop/export-google-doc validates script.google.com URL and returns pre-populated Doc URL', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const forwardedCalls = [];

  const testApp = express();
  testApp.use(express.json());
  testApp.use(
    '/api/workshop',
    createWorkshopRouter({
      supabaseService: mockSupabase,
      geminiService: mockGemini,
      config: {},
      fetchImpl: async (url, init) => {
        forwardedCalls.push({ url, init });
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              ok: true,
              id: 'doc_script_123',
              url: 'https://docs.google.com/document/d/doc_script_123/edit',
            }),
        };
      },
    })
  );

  await withServer(testApp, async (baseUrl) => {
    // Reject non-Apps-Script URLs cleanly (SSRF guard)
    const badRes = await fetch(`${baseUrl}/api/workshop/export-google-doc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        noteTitle: 'Duel Outline',
        markdownContent: '## Beats\n- Clash',
        appsScriptUrl: 'https://evil.example.com/steal',
      }),
    });
    assert.equal(badRes.status, 400);

    // Forward valid Apps Script URL and return Google Doc URL
    const okRes = await fetch(`${baseUrl}/api/workshop/export-google-doc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookTitle: 'Inner Shadows',
        chapterLabel: 'Chapter 4',
        persona: 'Olivia (Novel Architect)',
        noteTitle: 'Duel Outline',
        markdownContent: '## Beats\n- Clash',
        appsScriptUrl: 'https://script.google.com/macros/s/test-deploy/exec',
      }),
    });
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.id, 'doc_script_123');
    assert.equal(data.url, 'https://docs.google.com/document/d/doc_script_123/edit');
    assert.equal(forwardedCalls.length, 1);
    assert.equal(forwardedCalls[0].url, 'https://script.google.com/macros/s/test-deploy/exec');
  });
});

test('POST /api/generate-image enforces IMAGE_GEN_PASSWORD via timingSafeEqual while leaving /api/upload-image unlocked', async () => {
  const mockSupabase = createMockSupabaseService();
  let geminiImageCalls = 0;
  const mockGemini = createMockGeminiService();
  const origGenerateImage = mockGemini.generateImage.bind(mockGemini);
  mockGemini.generateImage = async (params) => {
    geminiImageCalls += 1;
    return origGenerateImage(params);
  };

  // 1. Missing IMAGE_GEN_PASSWORD -> 403 Forbidden without calling Gemini
  const appMissingPwd = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      imageGenPassword: '',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(appMissingPwd, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'any-password',
      },
      body: JSON.stringify({ entityId: 'ent-1' }),
    });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'Image generation is locked.' });
    assert.equal(geminiImageCalls, 0);
  });

  // 2. Configured IMAGE_GEN_PASSWORD -> 403 when missing/wrong, 200 via header or body, /upload-image unlocked
  const appWithPwd = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      imageGenPassword: 'colab-secret-password',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(appWithPwd, async (baseUrl) => {
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Locked Image Novel',
        author: 'A. Writer',
        chapters: [{ title: 'Chapter 1', raw_text: 'Clara climbed the lighthouse.' }],
      }),
    });
    const created = await createRes.json();
    const analyzeRes = await fetch(`${baseUrl}/api/analyze-chapter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: created.book.id, chapterId: created.chapters[0].id }),
    });
    const analyzed = await analyzeRes.json();
    const clara = analyzed.entities.find((e) => e.entity_type === 'character');
    assert.ok(clara);

    // Wrong password -> 403, Gemini not called
    const wrongRes = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'wrong-password',
      },
      body: JSON.stringify({ entityId: clara.id }),
    });
    assert.equal(wrongRes.status, 403);
    assert.deepEqual(await wrongRes.json(), { error: 'Image generation is locked.' });
    assert.equal(geminiImageCalls, 0);

    // Verify endpoint -> 403 on bad password, 200 on valid password
    const badVerify = await fetch(`${baseUrl}/api/verify-image-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-image-gen-password': 'nope' },
      body: JSON.stringify({}),
    });
    assert.equal(badVerify.status, 403);

    const goodVerify = await fetch(`${baseUrl}/api/verify-image-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-image-gen-password': 'colab-secret-password',
      },
      body: JSON.stringify({}),
    });
    assert.equal(goodVerify.status, 200);
    assert.deepEqual(await goodVerify.json(), { unlocked: true });

    // Valid password via body -> 200
    const bodyAuthRes = await fetch(`${baseUrl}/api/generate-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entityId: clara.id,
        password: 'colab-secret-password',
      }),
    });
    assert.equal(bodyAuthRes.status, 200);
    assert.equal(geminiImageCalls, 1);

    // Custom upload remains unlocked with zero password
    const customPng = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 90, g: 120, b: 150 } },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.append('entityId', clara.id);
    form.append('image', new Blob([customPng], { type: 'image/png' }), 'colab-result.png');
    const uploadRes = await fetch(`${baseUrl}/api/upload-image`, {
      method: 'POST',
      body: form,
    });
    assert.equal(uploadRes.status, 200);
    const uploadData = await uploadRes.json();
    assert.equal(uploadData.entity.is_custom_image, true);
  });
});

test('POST /api/books, GET /api/books, and PATCH /api/books/:bookId persist and validate series_name and series_order', async () => {
  const mockSupabase = createMockSupabaseService();
  const mockGemini = createMockGeminiService();
  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: mockGemini,
  });

  await withServer(app, async (baseUrl) => {
    const badCreate = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Invalid Series Book',
        series_name: 'Chronicles',
        series_order: -1,
        chapters: [{ title: 'Ch 1', raw_text: 'Text.' }],
      }),
    });
    assert.equal(badCreate.status, 400);

    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Floor Two Interlude',
        author: 'Matt Dinniman',
        series_name: 'Dungeon Crawler Carl',
        series_order: 1.5,
        chapters: [{ title: 'Chapter 1', raw_text: 'Opening scene.' }],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.book.series_name, 'Dungeon Crawler Carl');
    assert.equal(created.book.series_order, 1.5);

    const listRes = await fetch(`${baseUrl}/api/books`);
    assert.equal(listRes.status, 200);
    const listed = await listRes.json();
    assert.equal(listed.books[0].series_name, 'Dungeon Crawler Carl');
    assert.equal(listed.books[0].series_order, 1.5);

    const patchRes = await fetch(`${baseUrl}/api/books/${created.book.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Floor Two Special',
        series_name: 'DCC Saga',
        series_order: 2,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.book.title, 'Floor Two Special');
    assert.equal(patched.book.series_name, 'DCC Saga');
    assert.equal(patched.book.series_order, 2);

    const clearRes = await fetch(`${baseUrl}/api/books/${created.book.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ series_name: '' }),
    });
    assert.equal(clearRes.status, 200);
    const cleared = await clearRes.json();
    assert.equal(cleared.book.series_name, null);
    assert.equal(cleared.book.series_order, null);
  });
});

test('GET /api/books and POST /api/books fall back cleanly if series columns are not yet migrated in Supabase', async () => {
  const mockSupabase = createMockSupabaseService();
  const baseFrom = mockSupabase.client.from;
  mockSupabase.client.from = (tableName) => {
    const builder = baseFrom(tableName);
    if (tableName !== 'books') return builder;
    const origSelect = builder.select.bind(builder);
    const origInsert = builder.insert.bind(builder);
    let hasSeriesSelect = false;
    let hasSeriesWrite = false;
    builder.select = (cols) => {
      if (typeof cols === 'string' && cols.includes('series_name')) {
        hasSeriesSelect = true;
      }
      return origSelect(cols);
    };
    builder.insert = (rows) => {
      const first = Array.isArray(rows) ? rows[0] : rows;
      if (first && ('series_name' in first || 'series_order' in first)) {
        hasSeriesWrite = true;
      }
      return origInsert(rows);
    };
    const origThen = builder.then.bind(builder);
    builder.then = (resolve, reject) => {
      if (hasSeriesSelect || hasSeriesWrite) {
        resolve({
          data: null,
          error: { code: '42703', message: 'column books.series_name does not exist' },
        });
        return;
      }
      return origThen(resolve, reject);
    };
    return builder;
  };

  const app = createApp({
    config: {
      nodeEnv: 'test',
      supabaseSchema: 'story_architect',
      supabaseBucketName: 'story-assets',
      missingEnvVars: [],
    },
    supabaseService: mockSupabase,
    geminiService: createMockGeminiService(),
  });

  await withServer(app, async (baseUrl) => {
    // Normal book creation still works without series columns
    const createRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Legacy Book',
        chapters: [{ title: 'Ch 1', raw_text: 'Content.' }],
      }),
    });
    assert.equal(createRes.status, 201);

    // Listing books succeeds instead of crashing with 500
    const listRes = await fetch(`${baseUrl}/api/books`);
    assert.equal(listRes.status, 200);
    const listed = await listRes.json();
    assert.equal(listed.books.length, 1);
    assert.equal(listed.books[0].title, 'Legacy Book');
    assert.equal(listed.books[0].series_name, null);

    // Explicitly setting series_name before migration returns helpful 400 message
    const seriesCreateRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Series Book',
        series_name: 'New Series',
        chapters: [{ title: 'Ch 1', raw_text: 'Content.' }],
      }),
    });
    assert.equal(seriesCreateRes.status, 400);
    const errPayload = await seriesCreateRes.json();
    assert.match(errPayload.error, /20261217_book_series\.sql/);
  });
});








