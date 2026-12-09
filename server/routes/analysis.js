import { Router } from 'express';
import { fetchAllRows, formatSupabaseError } from '../services/supabase.js';
import {
  buildRollingStateFromChapters,
  normalizeKey,
  reconcileChapterAnalysis,
  sanitizeRollingState,
} from '../services/rollingState.js';

export function createAnalysisRouter({ supabaseService, geminiService }) {
  const router = Router();

  // POST /api/analyze-chapter — Sequential single-chapter AI analysis + persistence
  router.post('/', async (req, res, next) => {
    const { bookId, chapterId, chapterNumber } = req.body || {};

    if (!bookId || (!chapterId && !chapterNumber)) {
      return res.status(400).json({
        error: 'Provide bookId and either chapterId or chapterNumber.',
      });
    }

    let db;
    let targetChapter = null;

    try {
      db = supabaseService.requireClient();

      // 1. Fetch book (including rolling_state)
      const { data: book, error: bookErr } = await db
        .from('books')
        .select('*')
        .eq('id', bookId)
        .single();

      if (bookErr || !book) {
        return res.status(404).json({
          error: bookErr
            ? formatSupabaseError(bookErr, supabaseService.schema)
            : 'Book not found.',
        });
      }

      // 2. Fetch target chapter and all book chapters to build a strict point-in-time rolling state
      const { data: allBookChapters, error: allChapErr } = await fetchAllRows(() =>
        db
          .from('chapters')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true })
          .order('id', { ascending: true })
      );

      if (allChapErr) {
        throw new Error(formatSupabaseError(allChapErr, supabaseService.schema));
      }

      const chapter = (allBookChapters || []).find((ch) =>
        chapterId ? ch.id === chapterId : Number(ch.chapter_number) === Number(chapterNumber)
      );

      if (!chapter) {
        return res.status(404).json({
          error: 'Chapter not found.',
        });
      }
      targetChapter = chapter;

      // Mark analyzing
      await db
        .from('chapters')
        .update({ status: 'analyzing' })
        .eq('id', chapter.id);

      // 3. Load ALL existing book entities (across PostgREST 1,000-row pages) for canonical reconciliation & portrait preservation
      const { data: existingEntities, error: entErr } = await fetchAllRows(() =>
        db
          .from('entities')
          .select('*')
          .eq('book_id', bookId)
          .order('id', { ascending: true })
      );

      if (entErr) {
        throw new Error(formatSupabaseError(entErr, supabaseService.schema));
      }

      // Build rolling state strictly from earlier chapters (< current chapter_number)
      // so re-analyzing an earlier chapter never leaks future titles or events into Gemini's prompt
      const priorCompletedChapters = (allBookChapters || []).filter(
        (ch) =>
          Number(ch.chapter_number) < Number(chapter.chapter_number) &&
          ch.status === 'completed' &&
          ch.analysis_json
      );
      const previousRollingState =
        priorCompletedChapters.length > 0
          ? buildRollingStateFromChapters(priorCompletedChapters)
          : chapter.chapter_number === 1
            ? sanitizeRollingState({})
            : sanitizeRollingState(book.rolling_state);

      // 4. Call Gemini Structured Outputs
      const rawAnalysis = await geminiService.analyzeChapter({
        bookTitle: book.title,
        author: book.author,
        chapterNumber: chapter.chapter_number,
        chapterTitle: chapter.title,
        chapterText: chapter.raw_text,
        rollingState: previousRollingState,
      });

      // 5. Deterministically reconcile rolling state, isNew flags, entities, and plot cells
      const {
        normalizedAnalysis,
        nextRollingState,
        entityUpserts,
        plotGridCells,
      } = reconcileChapterAnalysis({
        previousRollingState,
        existingEntities: existingEntities || [],
        rawAnalysis,
        chapterNumber: chapter.chapter_number,
        chapterTitle: chapter.title,
        bookTitle: book.title,
        author: book.author,
      });

      // 6. Persist entities (preserving existing portraits & is_custom_image)
      const existingByKey = new Map();
      const registerExistingEntity = (ent) => {
        if (!ent) return;
        existingByKey.set(`${ent.entity_type}::${normalizeKey(ent.name)}`, ent);
        const exactLower = String(ent.name || '').trim().toLowerCase();
        if (exactLower) {
          existingByKey.set(`${ent.entity_type}::${exactLower}`, ent);
        }
      };
      for (const ent of existingEntities || []) {
        registerExistingEntity(ent);
      }

      const updateExistingEntityRow = async (existingRow, item) => {
        const nextMetadata = {
          ...(item.metadata_json && typeof item.metadata_json === 'object'
            ? item.metadata_json
            : {}),
          ...(existingRow.metadata_json?.imageLocked ? { imageLocked: true } : {}),
        };
        const { data: updatedRow, error: updateEntErr } = await db
          .from('entities')
          .update({
            first_chapter_number: Math.min(
              Number(existingRow.first_chapter_number) || item.first_chapter_number,
              item.first_chapter_number
            ),
            metadata_json: nextMetadata,
            visual_prompt: item.visual_prompt || existingRow.visual_prompt,
          })
          .eq('id', existingRow.id)
          .select('*')
          .single();

        if (updateEntErr) {
          throw new Error(formatSupabaseError(updateEntErr, supabaseService.schema));
        }
        registerExistingEntity(updatedRow || { ...existingRow, metadata_json: nextMetadata });
      };

      for (const item of entityUpserts) {
        const lookupKey = `${item.entity_type}::${normalizeKey(item.name)}`;
        const exactKey = `${item.entity_type}::${String(item.name || '').trim().toLowerCase()}`;
        const existing = existingByKey.get(lookupKey) || existingByKey.get(exactKey);

        if (existing) {
          await updateExistingEntityRow(existing, item);
        } else {
          const { data: insertedRow, error: insertEntErr } = await db
            .from('entities')
            .insert({
              book_id: bookId,
              first_chapter_number: item.first_chapter_number,
              entity_type: item.entity_type,
              name: item.name,
              metadata_json: item.metadata_json,
              visual_prompt: item.visual_prompt,
              image_url: null,
              is_custom_image: false,
            })
            .select('*')
            .single();

          if (insertEntErr) {
            const isDuplicateErr =
              insertEntErr.code === '23505' ||
              /duplicate key value violates unique constraint/i.test(insertEntErr.message || '');
            if (isDuplicateErr) {
              const { data: candidates } = await db
                .from('entities')
                .select('*')
                .eq('book_id', bookId)
                .eq('entity_type', item.entity_type)
                .ilike('name', item.name);
              const matched = (candidates || []).find(
                (row) => normalizeKey(row.name) === normalizeKey(item.name)
              ) || candidates?.[0];
              if (matched) {
                await updateExistingEntityRow(matched, item);
                continue;
              }
            }
            throw new Error(formatSupabaseError(insertEntErr, supabaseService.schema));
          }

          registerExistingEntity(
            insertedRow || {
              book_id: bookId,
              first_chapter_number: item.first_chapter_number,
              entity_type: item.entity_type,
              name: item.name,
              metadata_json: item.metadata_json,
              visual_prompt: item.visual_prompt,
            }
          );
        }
      }

      // 7. Replace plot_grid_cells for this chapter so re-analysis stays clean
      const { error: delGridErr } = await db
        .from('plot_grid_cells')
        .delete()
        .eq('book_id', bookId)
        .eq('chapter_number', chapter.chapter_number);

      if (delGridErr) {
        throw new Error(formatSupabaseError(delGridErr, supabaseService.schema));
      }

      if (plotGridCells.length > 0) {
        const { error: insertGridErr } = await db.from('plot_grid_cells').insert(
          plotGridCells.map((cell) => ({
            book_id: bookId,
            chapter_number: cell.chapter_number,
            plot_column_name: cell.plot_column_name,
            is_main_plot: cell.is_main_plot,
            summary: cell.summary,
          }))
        );
        if (insertGridErr) {
          throw new Error(formatSupabaseError(insertGridErr, supabaseService.schema));
        }
      }

      // Recompute rolling_state across all completed chapters so re-analyzing an earlier chapter
      // updates earlier facts without erasing later completed chapters' rolling state
      const updatedChaptersSnapshot = (allBookChapters || []).map((c) =>
        c.id === chapter.id
          ? { ...c, analysis_json: normalizedAnalysis, status: 'completed' }
          : c
      );
      const hasLaterCompleted = updatedChaptersSnapshot.some(
        (c) => Number(c.chapter_number) > Number(chapter.chapter_number) && c.status === 'completed'
      );
      const persistedRollingState = hasLaterCompleted
        ? buildRollingStateFromChapters(updatedChaptersSnapshot)
        : nextRollingState;

      // 8. Save chapter analysis & updated rolling state immediately
      const [{ data: updatedChapter, error: saveChapErr }, { error: saveBookErr }] =
        await Promise.all([
          db
            .from('chapters')
            .update({
              analysis_json: normalizedAnalysis,
              status: 'completed',
            })
            .eq('id', chapter.id)
            .select('*')
            .single(),
          db
            .from('books')
            .update({ rolling_state: persistedRollingState })
            .eq('id', bookId),
        ]);

      if (saveChapErr || saveBookErr) {
        throw new Error(formatSupabaseError(saveChapErr || saveBookErr, supabaseService.schema));
      }

      // 9. Return fresh entities & plot grid cells for immediate UI sync
      const [{ data: allEntities }, { data: allPlotCells }] = await Promise.all([
        fetchAllRows(() =>
          db
            .from('entities')
            .select('*')
            .eq('book_id', bookId)
            .order('first_chapter_number', { ascending: true })
            .order('id', { ascending: true })
        ),
        fetchAllRows(() =>
          db
            .from('plot_grid_cells')
            .select('*')
            .eq('book_id', bookId)
            .order('chapter_number', { ascending: true })
            .order('id', { ascending: true })
        ),
      ]);

      res.json({
        chapter: updatedChapter,
        rollingState: persistedRollingState,
        entities: allEntities || [],
        plotGridCells: allPlotCells || [],
      });
    } catch (err) {
      if (db && targetChapter?.id) {
        try {
          await db
            .from('chapters')
            .update({ status: 'error' })
            .eq('id', targetChapter.id);
        } catch {
          // Best effort status update
        }
      }
      next(err);
    }
  });

  // POST /api/analyze-chapter/plot-cell — Scan a single chapter for a specific Plot Grid column
  router.post('/plot-cell', async (req, res, next) => {
    try {
      const { bookId, chapterId, chapterNumber, plotColumnName } = req.body || {};
      const cleanColumn = String(plotColumnName || '').trim();

      if (!bookId || (!chapterId && !chapterNumber) || !cleanColumn) {
        return res.status(400).json({
          error: 'Provide bookId, chapterId (or chapterNumber), and plotColumnName.',
        });
      }

      const db = supabaseService.requireClient();

      const { data: book, error: bookErr } = await db
        .from('books')
        .select('*')
        .eq('id', bookId)
        .single();

      if (bookErr || !book) {
        return res.status(404).json({
          error: bookErr
            ? formatSupabaseError(bookErr, supabaseService.schema)
            : 'Book not found.',
        });
      }

      const { data: bookChapters, error: chapErr } = await fetchAllRows(() =>
        db
          .from('chapters')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true })
          .order('id', { ascending: true })
      );

      if (chapErr) {
        throw new Error(formatSupabaseError(chapErr, supabaseService.schema));
      }

      const chapter = (bookChapters || []).find((ch) =>
        chapterId ? ch.id === chapterId : Number(ch.chapter_number) === Number(chapterNumber)
      );

      if (!chapter) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }

      if (!chapter.raw_text || !chapter.raw_text.trim()) {
        return res.status(400).json({ error: 'Chapter has no text available to scan.' });
      }

      const { data: existingCells, error: cellErr } = await fetchAllRows(() =>
        db
          .from('plot_grid_cells')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true })
          .order('id', { ascending: true })
      );

      if (cellErr) {
        throw new Error(formatSupabaseError(cellErr, supabaseService.schema));
      }

      const targetKey = normalizeKey(cleanColumn);
      const isMainPlot = targetKey === 'main plot';
      const rollingCols = Array.isArray(book.rolling_state?.subplotColumns)
        ? book.rolling_state.subplotColumns
        : [];
      const matchedRollingCol = rollingCols.find((col) => normalizeKey(col) === targetKey);
      const matchedCellCol = (existingCells || []).find(
        (c) => normalizeKey(c.plot_column_name) === targetKey
      )?.plot_column_name;
      const canonicalCol = isMainPlot
        ? 'Main Plot'
        : matchedRollingCol || matchedCellCol || cleanColumn;

      const existingThreadExamples = (existingCells || []).filter(
        (c) =>
          normalizeKey(c.plot_column_name) === targetKey &&
          Number(c.chapter_number) !== Number(chapter.chapter_number)
      );

      const scanResult = await geminiService.scanChapterForPlotThread({
        bookTitle: book.title,
        author: book.author,
        chapterNumber: chapter.chapter_number,
        chapterTitle: chapter.title,
        chapterText: chapter.raw_text,
        plotColumnName: canonicalCol,
        isMainPlot,
        existingThreadExamples,
      });

      const summary = String(scanResult?.summary || '').trim();
      const rationale = String(scanResult?.rationale || '').trim();
      const found = Boolean(scanResult?.hasActivity) && summary.length > 0 && summary !== '—' && summary !== '-';

      if (!found) {
        return res.json({
          found: false,
          cell: null,
          summary: '',
          rationale:
            rationale ||
            `Nothing related to "${canonicalCol}" was found in this chapter.`,
          plotGridCells: existingCells || [],
        });
      }

      // Remove any existing duplicate cell for this chapter + column
      const matchingRows = (existingCells || []).filter(
        (c) =>
          Number(c.chapter_number) === Number(chapter.chapter_number) &&
          normalizeKey(c.plot_column_name) === targetKey
      );
      for (const oldRow of matchingRows) {
        const { error: delErr } = await db
          .from('plot_grid_cells')
          .delete()
          .eq('id', oldRow.id);
        if (delErr) {
          throw new Error(formatSupabaseError(delErr, supabaseService.schema));
        }
      }

      const { data: insertedRows, error: insErr } = await db
        .from('plot_grid_cells')
        .insert({
          book_id: bookId,
          chapter_number: chapter.chapter_number,
          plot_column_name: canonicalCol,
          is_main_plot: isMainPlot,
          summary,
        })
        .select('*');

      if (insErr) {
        throw new Error(formatSupabaseError(insErr, supabaseService.schema));
      }

      const insertedCell = Array.isArray(insertedRows) ? insertedRows[0] : insertedRows;

      // Keep chapter.analysis_json.plotGridUpdates & book.rolling_state.subplotColumns in sync
      let updatedChapter = chapter;
      if (chapter.analysis_json && typeof chapter.analysis_json === 'object') {
        const prevUpdates = Array.isArray(chapter.analysis_json.plotGridUpdates)
          ? chapter.analysis_json.plotGridUpdates
          : [];
        const filteredUpdates = prevUpdates.filter(
          (u) => normalizeKey(u?.plotColumnName) !== targetKey
        );
        const nextUpdates = [
          ...filteredUpdates,
          {
            plotColumnName: canonicalCol,
            isMainPlot,
            summary,
          },
        ];
        const nextAnalysis = {
          ...chapter.analysis_json,
          plotGridUpdates: nextUpdates,
        };
        const { data: savedChap, error: chapSaveErr } = await db
          .from('chapters')
          .update({ analysis_json: nextAnalysis })
          .eq('id', chapter.id)
          .select('*')
          .single();

        if (chapSaveErr) {
          throw new Error(formatSupabaseError(chapSaveErr, supabaseService.schema));
        }
        updatedChapter = savedChap;
      }

      const nextRollingState = sanitizeRollingState({
        ...(book.rolling_state || {}),
        subplotColumns: [...rollingCols, canonicalCol],
      });
      const { error: bookSaveErr } = await db
        .from('books')
        .update({ rolling_state: nextRollingState })
        .eq('id', bookId);

      if (bookSaveErr) {
        throw new Error(formatSupabaseError(bookSaveErr, supabaseService.schema));
      }

      const { data: allPlotCells, error: reloadErr } = await fetchAllRows(() =>
        db
          .from('plot_grid_cells')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true })
          .order('id', { ascending: true })
      );

      if (reloadErr) {
        throw new Error(formatSupabaseError(reloadErr, supabaseService.schema));
      }

      res.json({
        found: true,
        cell: insertedCell,
        summary,
        rationale,
        plotGridCells: allPlotCells || [],
        chapter: updatedChapter,
        rollingState: nextRollingState,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
