import { Router } from 'express';
import { formatSupabaseError } from '../services/supabase.js';
import {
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

      // 2. Fetch target chapter
      let chapterQuery = db.from('chapters').select('*').eq('book_id', bookId);
      if (chapterId) {
        chapterQuery = chapterQuery.eq('id', chapterId);
      } else {
        chapterQuery = chapterQuery.eq('chapter_number', Number(chapterNumber));
      }

      const { data: chapter, error: chapErr } = await chapterQuery.single();
      if (chapErr || !chapter) {
        return res.status(404).json({
          error: chapErr
            ? formatSupabaseError(chapErr, supabaseService.schema)
            : 'Chapter not found.',
        });
      }
      targetChapter = chapter;

      // Mark analyzing
      await db
        .from('chapters')
        .update({ status: 'analyzing' })
        .eq('id', chapter.id);

      // 3. Load existing book entities for canonical reconciliation & portrait preservation
      const { data: existingEntities, error: entErr } = await db
        .from('entities')
        .select('*')
        .eq('book_id', bookId);

      if (entErr) {
        throw new Error(formatSupabaseError(entErr, supabaseService.schema));
      }

      const previousRollingState = sanitizeRollingState(book.rolling_state);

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
      });

      // 6. Persist entities (preserving existing portraits & is_custom_image)
      const existingByKey = new Map();
      for (const ent of existingEntities || []) {
        existingByKey.set(`${ent.entity_type}::${normalizeKey(ent.name)}`, ent);
      }

      for (const item of entityUpserts) {
        const lookupKey = `${item.entity_type}::${normalizeKey(item.name)}`;
        const existing = existingByKey.get(lookupKey);

        if (existing) {
          const { error: updateEntErr } = await db
            .from('entities')
            .update({
              first_chapter_number: item.first_chapter_number,
              metadata_json: item.metadata_json,
              visual_prompt: item.visual_prompt || existing.visual_prompt,
            })
            .eq('id', existing.id);

          if (updateEntErr) {
            throw new Error(formatSupabaseError(updateEntErr, supabaseService.schema));
          }
        } else {
          const { error: insertEntErr } = await db.from('entities').insert({
            book_id: bookId,
            first_chapter_number: item.first_chapter_number,
            entity_type: item.entity_type,
            name: item.name,
            metadata_json: item.metadata_json,
            visual_prompt: item.visual_prompt,
            image_url: null,
            is_custom_image: false,
          });

          if (insertEntErr) {
            throw new Error(formatSupabaseError(insertEntErr, supabaseService.schema));
          }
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
            .update({ rolling_state: nextRollingState })
            .eq('id', bookId),
        ]);

      if (saveChapErr || saveBookErr) {
        throw new Error(formatSupabaseError(saveChapErr || saveBookErr, supabaseService.schema));
      }

      // 9. Return fresh entities & plot grid cells for immediate UI sync
      const [{ data: allEntities }, { data: allPlotCells }] = await Promise.all([
        db
          .from('entities')
          .select('*')
          .eq('book_id', bookId)
          .order('first_chapter_number', { ascending: true }),
        db
          .from('plot_grid_cells')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true }),
      ]);

      res.json({
        chapter: updatedChapter,
        rollingState: nextRollingState,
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

  return router;
}
