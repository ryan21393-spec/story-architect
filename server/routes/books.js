import { Router } from 'express';
import {
  fetchAllRows,
  formatSupabaseError,
  isMissingColumnError,
} from '../services/supabase.js';
import {
  buildRollingStateFromChapters,
  DEFAULT_ROLLING_STATE,
  sanitizeRollingState,
} from '../services/rollingState.js';

function parseSeriesFields(body = {}) {
  const hasSeriesName = body.series_name !== undefined || body.seriesName !== undefined;
  const rawSeriesName = body.series_name !== undefined ? body.series_name : body.seriesName;
  const seriesName = hasSeriesName ? String(rawSeriesName ?? '').trim() || null : undefined;

  const hasSeriesOrder = body.series_order !== undefined || body.seriesOrder !== undefined;
  const rawSeriesOrder = body.series_order !== undefined ? body.series_order : body.seriesOrder;
  let seriesOrder;

  if (hasSeriesOrder) {
    if (rawSeriesOrder === null || rawSeriesOrder === '' || rawSeriesOrder === undefined) {
      seriesOrder = null;
    } else {
      const parsed = Number(rawSeriesOrder);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return {
          error: 'Series book number must be a valid non-negative number (e.g., 1, 1.5, 2).',
        };
      }
      seriesOrder = parsed;
    }
  }

  return { seriesName, seriesOrder, error: null };
}

function normalizeBookSeries(book) {
  const rawOrder = book?.series_order;
  const parsedOrder =
    rawOrder === null || rawOrder === undefined || rawOrder === '' ? null : Number(rawOrder);
  return {
    series_name: String(book?.series_name || '').trim() || null,
    series_order: parsedOrder !== null && Number.isFinite(parsedOrder) ? parsedOrder : null,
  };
}

export function createBooksRouter({ supabaseService }) {
  const router = Router();

  // GET /api/books — Bookshelf listing with chapter progress counts
  router.get('/', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();

      let { data: books, error: booksError } = await db
        .from('books')
        .select(
          'id, title, author, series_name, series_order, mode, parent_book_id, fork_chapter_number, rolling_state, created_at'
        )
        .order('created_at', { ascending: false });

      if (booksError && isMissingColumnError(booksError, /series_(name|order)/i)) {
        const fallback = await db
          .from('books')
          .select(
            'id, title, author, mode, parent_book_id, fork_chapter_number, rolling_state, created_at'
          )
          .order('created_at', { ascending: false });
        books = fallback.data;
        booksError = fallback.error;
      }

      if (booksError) {
        return res.status(500).json({
          error: formatSupabaseError(booksError, supabaseService.schema),
        });
      }

      if (!books || books.length === 0) {
        return res.json({ books: [] });
      }

      const bookIds = books.map((b) => b.id);

      const [{ data: chapters, error: chapErr }, { data: entities, error: entErr }] =
        await Promise.all([
          fetchAllRows(() =>
            db
              .from('chapters')
              .select('id, book_id, chapter_number, status')
              .in('book_id', bookIds)
              .order('id', { ascending: true })
          ),
          fetchAllRows(() =>
            db
              .from('entities')
              .select('id, book_id, entity_type, image_url')
              .in('book_id', bookIds)
              .order('id', { ascending: true })
          ),
        ]);

      if (chapErr) {
        return res.status(500).json({ error: formatSupabaseError(chapErr, supabaseService.schema) });
      }
      if (entErr) {
        return res.status(500).json({ error: formatSupabaseError(entErr, supabaseService.schema) });
      }

      const chapterStats = new Map();
      for (const ch of chapters || []) {
        const entry = chapterStats.get(ch.book_id) || { total: 0, completed: 0, errors: 0 };
        entry.total += 1;
        if (ch.status === 'completed') entry.completed += 1;
        if (ch.status === 'error') entry.errors += 1;
        chapterStats.set(ch.book_id, entry);
      }

      const entityStats = new Map();
      for (const ent of entities || []) {
        const entry = entityStats.get(ent.book_id) || {
          characters: 0,
          locations: 0,
          items: 0,
          coverImageUrl: null,
        };
        if (ent.entity_type === 'character') entry.characters += 1;
        if (ent.entity_type === 'location') entry.locations += 1;
        if (ent.entity_type === 'item') entry.items += 1;
        if (!entry.coverImageUrl && ent.image_url) {
          entry.coverImageUrl = ent.image_url;
        }
        entityStats.set(ent.book_id, entry);
      }

      const enriched = books.map((book) => {
        const cStats = chapterStats.get(book.id) || { total: 0, completed: 0, errors: 0 };
        const eStats = entityStats.get(book.id) || {
          characters: 0,
          locations: 0,
          items: 0,
          coverImageUrl: null,
        };
        return {
          ...book,
          ...normalizeBookSeries(book),
          mode: book.mode || 'archive',
          rolling_state: sanitizeRollingState(book.rolling_state),
          stats: {
            totalChapters: cStats.total,
            completedChapters: cStats.completed,
            errorChapters: cStats.errors,
            characterCount: eStats.characters,
            locationCount: eStats.locations,
            itemCount: eStats.items,
            coverImageUrl: eStats.coverImageUrl,
          },
        };
      });

      res.json({ books: enriched });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/books — Save a newly ingested book + reviewed chapters
  router.post('/', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { title, author = '', chapters, mode = 'archive' } = req.body || {};

      if (!title || typeof title !== 'string' || !title.trim()) {
        return res.status(400).json({ error: 'Book title is required.' });
      }
      if (!Array.isArray(chapters) || chapters.length === 0) {
        return res.status(400).json({ error: 'At least one chapter is required.' });
      }

      const seriesFields = parseSeriesFields(req.body);
      if (seriesFields.error) {
        return res.status(400).json({ error: seriesFields.error });
      }

      const cleanedChapters = chapters
        .map((ch, idx) => ({
          chapter_number: idx + 1,
          title: String(ch?.title || `Chapter ${idx + 1}`).trim(),
          raw_text: String(ch?.raw_text ?? ch?.text ?? '').trim(),
          status: 'pending',
        }))
        .filter((ch) => ch.raw_text.length > 0);

      if (cleanedChapters.length === 0) {
        return res.status(400).json({ error: 'Chapters cannot all be empty.' });
      }

      const bookMode = mode === 'workshop' ? 'workshop' : 'archive';

      const baseInsertPayload = {
        title: title.trim(),
        author: String(author || '').trim() || null,
        mode: bookMode,
        rolling_state: DEFAULT_ROLLING_STATE,
      };
      const hasNonEmptySeries =
        Boolean(seriesFields.seriesName) ||
        (seriesFields.seriesOrder !== undefined && seriesFields.seriesOrder !== null);

      let { data: book, error: bookError } = await db
        .from('books')
        .insert({
          ...baseInsertPayload,
          series_name: seriesFields.seriesName ?? null,
          series_order:
            seriesFields.seriesName === null ? null : (seriesFields.seriesOrder ?? null),
        })
        .select('*')
        .single();

      if (bookError && isMissingColumnError(bookError, /series_(name|order)/i)) {
        if (hasNonEmptySeries) {
          return res.status(400).json({
            error:
              'Series columns (series_name, series_order) are not in Supabase yet. Please run supabase/migrations/20261217_book_series.sql in the Supabase SQL Editor.',
          });
        }
        const fallbackInsert = await db
          .from('books')
          .insert(baseInsertPayload)
          .select('*')
          .single();
        book = fallbackInsert.data;
        bookError = fallbackInsert.error;
      }

      if (bookError) {
        return res.status(500).json({
          error: formatSupabaseError(bookError, supabaseService.schema),
        });
      }

      const chapterRows = cleanedChapters.map((ch, idx) => ({
        book_id: book.id,
        chapter_number: idx + 1,
        title: ch.title,
        raw_text: ch.raw_text,
        status: 'pending',
      }));

      const { data: insertedChapters, error: chaptersError } = await db
        .from('chapters')
        .insert(chapterRows)
        .select('*')
        .order('chapter_number', { ascending: true });

      if (chaptersError) {
        // Roll back book creation if chapter insertion failed
        await db.from('books').delete().eq('id', book.id);
        return res.status(500).json({
          error: formatSupabaseError(chaptersError, supabaseService.schema),
        });
      }

      res.status(201).json({
        book: {
          ...book,
          ...normalizeBookSeries(book),
          mode: book.mode || bookMode,
          rolling_state: sanitizeRollingState(book.rolling_state),
        },
        chapters: insertedChapters || [],
        entities: [],
        plotGridCells: [],
        workshopNotes: [],
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/books/:bookId — Full book workspace payload
  router.get('/:bookId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;

      const { data: book, error: bookError } = await db
        .from('books')
        .select('*')
        .eq('id', bookId)
        .single();

      if (bookError || !book) {
        const status = bookError?.code === 'PGRST116' ? 404 : 500;
        return res.status(status).json({
          error:
            status === 404
              ? 'Book not found.'
              : formatSupabaseError(bookError, supabaseService.schema),
        });
      }

      const [
        { data: chapters, error: chapErr },
        { data: entities, error: entErr },
        { data: plotGridCells, error: gridErr },
        { data: workshopNotes, error: notesErr },
      ] = await Promise.all([
        fetchAllRows(() =>
          db
            .from('chapters')
            .select('*')
            .eq('book_id', bookId)
            .order('chapter_number', { ascending: true })
            .order('id', { ascending: true })
        ),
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
        fetchAllRows(() =>
          db
            .from('workshop_notes')
            .select('*')
            .eq('book_id', bookId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
        ),
      ]);

      if (chapErr || entErr || gridErr) {
        return res.status(500).json({
          error: formatSupabaseError(chapErr || entErr || gridErr, supabaseService.schema),
        });
      }
      if (notesErr && notesErr.code !== '42P01') {
        return res.status(500).json({
          error: formatSupabaseError(notesErr, supabaseService.schema),
        });
      }

      res.json({
        book: {
          ...book,
          ...normalizeBookSeries(book),
          mode: book.mode || 'archive',
          rolling_state: sanitizeRollingState(book.rolling_state),
        },
        chapters: chapters || [],
        entities: entities || [],
        plotGridCells: plotGridCells || [],
        workshopNotes: workshopNotes || [],
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/books/:bookId — Update book title, author, series, mode, or add a Plot Grid subplot column
  router.patch('/:bookId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;
      const updates = {};

      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim();
      }
      if (req.body?.author === null || typeof req.body?.author === 'string') {
        updates.author = String(req.body.author || '').trim() || null;
      }

      const seriesFields = parseSeriesFields(req.body);
      if (seriesFields.error) {
        return res.status(400).json({ error: seriesFields.error });
      }
      if (seriesFields.seriesName !== undefined) {
        updates.series_name = seriesFields.seriesName;
        if (seriesFields.seriesName === null && seriesFields.seriesOrder === undefined) {
          updates.series_order = null;
        }
      }
      if (seriesFields.seriesOrder !== undefined) {
        updates.series_order = seriesFields.seriesOrder;
      }

      if (req.body?.mode !== undefined) {
        if (req.body.mode !== 'archive' && req.body.mode !== 'workshop') {
          return res.status(400).json({
            error: 'Book mode must be either "archive" or "workshop".',
          });
        }
        updates.mode = req.body.mode;
      }

      const addSubplotColumn =
        typeof req.body?.addSubplotColumn === 'string' ? req.body.addSubplotColumn.trim() : '';

      if (!addSubplotColumn && Object.keys(updates).length === 0) {
        return res.status(400).json({
          error: 'Provide a valid title, author, series, mode, or subplot column to update.',
        });
      }

      if (addSubplotColumn) {
        const { data: existingBook, error: fetchErr } = await db
          .from('books')
          .select('*')
          .eq('id', bookId)
          .single();

        if (fetchErr || !existingBook) {
          return res.status(404).json({
            error: fetchErr
              ? formatSupabaseError(fetchErr, supabaseService.schema)
              : 'Book not found.',
          });
        }

        const currentState = sanitizeRollingState(existingBook.rolling_state);
        updates.rolling_state = sanitizeRollingState({
          ...currentState,
          subplotColumns: [...(currentState.subplotColumns || []), addSubplotColumn],
        });
      }

      let { data: book, error } = await db
        .from('books')
        .update(updates)
        .eq('id', bookId)
        .select('*')
        .single();

      if (error && isMissingColumnError(error, /series_(name|order)/i)) {
        const tryingToSetSeries =
          Boolean(updates.series_name) ||
          (updates.series_order !== undefined && updates.series_order !== null);
        if (tryingToSetSeries) {
          return res.status(400).json({
            error:
              'Series columns (series_name, series_order) are not in Supabase yet. Please run supabase/migrations/20261217_book_series.sql in the Supabase SQL Editor.',
          });
        }
        const { series_name: _sn, series_order: _so, ...nonSeriesUpdates } = updates;
        if (Object.keys(nonSeriesUpdates).length > 0) {
          const fallbackUpdate = await db
            .from('books')
            .update(nonSeriesUpdates)
            .eq('id', bookId)
            .select('*')
            .single();
          book = fallbackUpdate.data;
          error = fallbackUpdate.error;
        }
      }

      if (error || !book) {
        return res.status(404).json({
          error: error ? formatSupabaseError(error, supabaseService.schema) : 'Book not found.',
        });
      }

      res.json({
        book: {
          ...book,
          ...normalizeBookSeries(book),
          mode: book.mode || 'archive',
          rolling_state: sanitizeRollingState(book.rolling_state),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/books/:bookId/fork — Branch a What-If Workshop book from Chapter X
  router.post('/:bookId/fork', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;
      const forkChapterNumber = Number.parseInt(req.body?.forkChapterNumber, 10);
      const whatIfPremise = String(req.body?.whatIfPremise || '').trim();
      const customTitle = String(req.body?.title || '').trim();

      if (!Number.isFinite(forkChapterNumber) || forkChapterNumber < 1) {
        return res.status(400).json({
          error: 'forkChapterNumber must be a positive integer (>= 1).',
        });
      }
      if (!whatIfPremise) {
        return res.status(400).json({
          error: 'whatIfPremise is required when creating a What-If branch.',
        });
      }

      const { data: sourceBook, error: bookErr } = await db
        .from('books')
        .select('*')
        .eq('id', bookId)
        .single();

      if (bookErr || !sourceBook) {
        return res.status(404).json({
          error: bookErr ? formatSupabaseError(bookErr, supabaseService.schema) : 'Source book not found.',
        });
      }

      const [
        { data: sourceChapters, error: chapErr },
        { data: sourceEntities, error: entErr },
        { data: sourceGridCells, error: gridErr },
      ] = await Promise.all([
        fetchAllRows(() =>
          db
            .from('chapters')
            .select('*')
            .eq('book_id', bookId)
            .order('chapter_number', { ascending: true })
            .order('id', { ascending: true })
        ),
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

      if (chapErr || entErr || gridErr) {
        return res.status(500).json({
          error: formatSupabaseError(chapErr || entErr || gridErr, supabaseService.schema),
        });
      }

      const baselineChapters = (sourceChapters || []).filter(
        (ch) => Number(ch.chapter_number) < forkChapterNumber
      );
      const baselineCompleted = baselineChapters.filter(
        (ch) => ch.status === 'completed' && ch.analysis_json
      );
      const baselineRollingState = buildRollingStateFromChapters(baselineCompleted);

      const branchedTitle =
        customTitle || `${sourceBook.title} — What-If (Ch. ${forkChapterNumber})`;

      const { data: forkedBook, error: forkCreateErr } = await db
        .from('books')
        .insert({
          title: branchedTitle,
          author: sourceBook.author || null,
          mode: 'workshop',
          parent_book_id: sourceBook.id,
          fork_chapter_number: forkChapterNumber,
          rolling_state: baselineRollingState,
        })
        .select('*')
        .single();

      if (forkCreateErr || !forkedBook) {
        return res.status(500).json({
          error: formatSupabaseError(forkCreateErr, supabaseService.schema),
        });
      }

      let copiedChapters = [];
      if (baselineChapters.length > 0) {
        const chapterClones = baselineChapters.map((ch) => ({
          book_id: forkedBook.id,
          chapter_number: ch.chapter_number,
          title: ch.title,
          raw_text: ch.raw_text,
          analysis_json: ch.analysis_json || null,
          status: ch.status || 'pending',
        }));
        const { data: insChaps, error: insChapsErr } = await db
          .from('chapters')
          .insert(chapterClones)
          .select('*')
          .order('chapter_number', { ascending: true });
        if (insChapsErr) {
          await db.from('books').delete().eq('id', forkedBook.id);
          return res.status(500).json({
            error: formatSupabaseError(insChapsErr, supabaseService.schema),
          });
        }
        copiedChapters = insChaps || [];
      }

      const filterNumericKeyObjBeforeFork = (obj) => {
        if (!obj || typeof obj !== 'object') return obj;
        const next = {};
        for (const [key, val] of Object.entries(obj)) {
          const n = Number.parseInt(key, 10);
          if (!Number.isFinite(n) || n < forkChapterNumber) {
            next[key] = val;
          }
        }
        return next;
      };

      const baselineEntities = (sourceEntities || []).filter((ent) => {
        const anchor = Number(ent.metadata_json?.chapterNumber ?? ent.first_chapter_number);
        return Number.isFinite(anchor) && anchor < forkChapterNumber;
      });

      let copiedEntities = [];
      if (baselineEntities.length > 0) {
        const entityClones = baselineEntities.map((ent) => {
          const meta =
            ent.metadata_json && typeof ent.metadata_json === 'object' ? { ...ent.metadata_json } : {};
          if (Array.isArray(meta.appearances)) {
            meta.appearances = meta.appearances.filter((n) => Number(n) < forkChapterNumber);
          }
          if (meta.chapterSynopses) {
            meta.chapterSynopses = filterNumericKeyObjBeforeFork(meta.chapterSynopses);
          }
          if (meta.chapterNotes) {
            meta.chapterNotes = filterNumericKeyObjBeforeFork(meta.chapterNotes);
          }
          if (Array.isArray(meta.additionalNames)) {
            meta.additionalNames = meta.additionalNames.filter(
              (a) =>
                Number.isFinite(Number(a?.firstChapterNumber)) &&
                Number(a.firstChapterNumber) < forkChapterNumber
            );
          }
          if (meta.traitFirstChapters && typeof meta.traitFirstChapters === 'object') {
            const scopedTraits = {};
            for (const [tKey, tCh] of Object.entries(meta.traitFirstChapters)) {
              if (Number(tCh) < forkChapterNumber) {
                scopedTraits[tKey] = Number(tCh);
              }
            }
            meta.traitFirstChapters = scopedTraits;
            if (Array.isArray(meta.traits)) {
              meta.traits = meta.traits.filter((t) => {
                const k = String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
                return scopedTraits[k] !== undefined || Number(ent.first_chapter_number) < forkChapterNumber;
              });
            }
          }
          return {
            book_id: forkedBook.id,
            first_chapter_number: ent.first_chapter_number,
            entity_type: ent.entity_type,
            name: ent.name,
            metadata_json: meta,
            visual_prompt: ent.visual_prompt || null,
            image_url: ent.image_url || null,
            is_custom_image: Boolean(ent.is_custom_image),
          };
        });

        const { data: insEnts, error: insEntsErr } = await db
          .from('entities')
          .insert(entityClones)
          .select('*')
          .order('first_chapter_number', { ascending: true });
        if (insEntsErr) {
          await db.from('books').delete().eq('id', forkedBook.id);
          return res.status(500).json({
            error: formatSupabaseError(insEntsErr, supabaseService.schema),
          });
        }
        copiedEntities = insEnts || [];
      }

      const baselineCells = (sourceGridCells || []).filter(
        (c) => Number(c.chapter_number) < forkChapterNumber
      );
      let copiedCells = [];
      if (baselineCells.length > 0) {
        const cellClones = baselineCells.map((c) => ({
          book_id: forkedBook.id,
          chapter_number: c.chapter_number,
          plot_column_name: c.plot_column_name,
          is_main_plot: Boolean(c.is_main_plot),
          summary: c.summary,
        }));
        const { data: insCells, error: insCellsErr } = await db
          .from('plot_grid_cells')
          .insert(cellClones)
          .select('*')
          .order('chapter_number', { ascending: true });
        if (insCellsErr) {
          await db.from('books').delete().eq('id', forkedBook.id);
          return res.status(500).json({
            error: formatSupabaseError(insCellsErr, supabaseService.schema),
          });
        }
        copiedCells = insCells || [];
      }

      const { data: initialNote, error: noteErr } = await db
        .from('workshop_notes')
        .insert({
          book_id: forkedBook.id,
          chapter_id: null,
          persona: 'olivia',
          action_type: 'what_if_branch',
          title: `What-If Divergence at Chapter ${forkChapterNumber}`,
          input_payload: {
            forkChapterNumber,
            whatIfPremise,
            sourceBookId: sourceBook.id,
            sourceBookTitle: sourceBook.title,
          },
          output_markdown: [
            `## What-If Branch: Chapter ${forkChapterNumber}`,
            '',
            `**Branched From:** ${sourceBook.title} (Chapters 1–${Math.max(0, forkChapterNumber - 1)} preserved as baseline history)`,
            '',
            `**Divergence Premise:** ${whatIfPremise}`,
          ].join('\n'),
        })
        .select('*')
        .single();

      if (noteErr) {
        await db.from('books').delete().eq('id', forkedBook.id);
        return res.status(500).json({
          error: formatSupabaseError(noteErr, supabaseService.schema),
        });
      }

      res.status(201).json({
        book: {
          ...forkedBook,
          mode: 'workshop',
          rolling_state: baselineRollingState,
        },
        chapters: copiedChapters,
        entities: copiedEntities,
        plotGridCells: copiedCells,
        workshopNotes: initialNote ? [initialNote] : [],
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/books/:bookId/chapters — Append or prepend one or more chapters to an existing book
  router.post('/:bookId/chapters', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;

      const { data: book, error: bookError } = await db
        .from('books')
        .select('id')
        .eq('id', bookId)
        .single();

      if (bookError || !book) {
        return res.status(404).json({
          error: bookError
            ? formatSupabaseError(bookError, supabaseService.schema)
            : 'Book not found.',
        });
      }

      const incomingList = Array.isArray(req.body?.chapters)
        ? req.body.chapters
        : req.body?.raw_text || req.body?.text
          ? [{ title: req.body.title, raw_text: req.body.raw_text ?? req.body.text }]
          : [];

      const cleaned = incomingList
        .map((ch) => ({
          title: String(ch?.title || '').trim(),
          raw_text: String(ch?.raw_text ?? ch?.text ?? '').trim(),
        }))
        .filter((ch) => ch.raw_text.length > 0);

      if (cleaned.length === 0) {
        return res.status(400).json({ error: 'Provide at least one non-empty chapter.' });
      }

      const position = req.body?.position === 'front' ? 'front' : 'end';
      const shiftChapterTitles = Boolean(req.body?.shiftChapterTitles);
      const isSpecialTitle = (t) =>
        /^(prologue|opening\s*\/\s*prologue|preface|foreword|overture|epilogue|afterword|interlude)\b/i.test(
          String(t || '').trim()
        );

      const { data: existingChapters, error: existingErr } = await fetchAllRows(() =>
        db
          .from('chapters')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true })
          .order('id', { ascending: true })
      );

      if (existingErr) {
        return res.status(500).json({
          error: formatSupabaseError(existingErr, supabaseService.schema),
        });
      }

      if (position === 'front' && existingChapters && existingChapters.length > 0) {
        const shiftOffset = cleaned.length;
        const numberedInsertedCount = cleaned.filter(
          (ch) => !isSpecialTitle(ch.title)
        ).length;

        const shiftNumericKeysObj = (obj) => {
          if (!obj || typeof obj !== 'object') return obj;
          const next = {};
          for (const [key, val] of Object.entries(obj)) {
            const parsedNum = Number.parseInt(key, 10);
            if (String(parsedNum) === String(key).trim() && Number.isFinite(parsedNum)) {
              next[String(parsedNum + shiftOffset)] = val;
            } else {
              next[key] = val;
            }
          }
          return next;
        };

        const shiftAdditionalNamesChapters = (list) => {
          if (!Array.isArray(list)) return list;
          return list.map((entry) => {
            if (!entry || typeof entry !== 'object') return entry;
            const next = { ...entry };
            if (Number.isFinite(Number(next.firstChapterNumber))) {
              next.firstChapterNumber = Number(next.firstChapterNumber) + shiftOffset;
            }
            if (Number.isFinite(Number(next.formerFromChapter))) {
              next.formerFromChapter = Number(next.formerFromChapter) + shiftOffset;
            }
            return next;
          });
        };

        const shiftTitleIfNumbered = (rawTitle) => {
          const trimmed = String(rawTitle || '').trim();
          if (!shiftChapterTitles || numberedInsertedCount <= 0 || isSpecialTitle(trimmed)) {
            return trimmed;
          }
          const match = trimmed.match(/^(?:chapter|ch\.?)\s+(\d+)(?:\s*([:\-–—.])\s*(.+))?$/i);
          if (!match) return trimmed;
          const nextNum = Number.parseInt(match[1], 10) + numberedInsertedCount;
          const subtitle = match[3] ? match[3].trim() : '';
          return subtitle ? `Chapter ${nextNum}: ${subtitle}` : `Chapter ${nextNum}`;
        };

        const shiftedTitleByOldNum = new Map();

        // 1. Shift existing chapters in descending order to avoid unique (book_id, chapter_number) collisions
        const descChapters = [...existingChapters].sort(
          (a, b) => Number(b.chapter_number) - Number(a.chapter_number)
        );
        for (const ch of descChapters) {
          const oldNum = Number(ch.chapter_number);
          const nextNum = oldNum + shiftOffset;
          const nextTitle = shiftTitleIfNumbered(ch.title);
          shiftedTitleByOldNum.set(oldNum, nextTitle);

          const updates = {
            chapter_number: nextNum,
            ...(nextTitle !== ch.title ? { title: nextTitle } : {}),
          };
          if (ch.analysis_json && typeof ch.analysis_json === 'object') {
            updates.analysis_json = {
              ...ch.analysis_json,
              ...(Array.isArray(ch.analysis_json.characters)
                ? {
                    characters: ch.analysis_json.characters.map((c) => ({
                      ...c,
                      additionalNames: shiftAdditionalNamesChapters(c.additionalNames),
                      ...(Array.isArray(c.traitDetails)
                        ? {
                            traitDetails: c.traitDetails.map((td) =>
                              td && Number.isFinite(Number(td.firstChapterNumber))
                                ? {
                                    ...td,
                                    firstChapterNumber: Number(td.firstChapterNumber) + shiftOffset,
                                  }
                                : td
                            ),
                          }
                        : {}),
                    })),
                  }
                : {}),
            };
          }

          const { error: shiftChapErr } = await db
            .from('chapters')
            .update(updates)
            .eq('id', ch.id);
          if (shiftChapErr) {
            return res.status(500).json({
              error: formatSupabaseError(shiftChapErr, supabaseService.schema),
            });
          }
        }

        // 2. Shift plot_grid_cells in descending order to avoid unique (book_id, chapter_number, plot_column_name) collisions
        const { data: existingCells, error: cellsErr } = await fetchAllRows(() =>
          db
            .from('plot_grid_cells')
            .select('*')
            .eq('book_id', bookId)
            .order('chapter_number', { ascending: false })
            .order('id', { ascending: true })
        );
        if (cellsErr) {
          return res.status(500).json({
            error: formatSupabaseError(cellsErr, supabaseService.schema),
          });
        }
        const descCells = [...(existingCells || [])].sort(
          (a, b) => Number(b.chapter_number) - Number(a.chapter_number)
        );
        for (const cell of descCells) {
          const { error: shiftCellErr } = await db
            .from('plot_grid_cells')
            .update({ chapter_number: Number(cell.chapter_number) + shiftOffset })
            .eq('id', cell.id);
          if (shiftCellErr) {
            return res.status(500).json({
              error: formatSupabaseError(shiftCellErr, supabaseService.schema),
            });
          }
        }

        // 3. Shift entity chapter references in descending order (to prevent Chapter N Setting/Plot Scene name collisions)
        const { data: existingEntities, error: entErr } = await fetchAllRows(() =>
          db
            .from('entities')
            .select('*')
            .eq('book_id', bookId)
            .order('first_chapter_number', { ascending: false })
            .order('id', { ascending: true })
        );
        if (entErr) {
          return res.status(500).json({
            error: formatSupabaseError(entErr, supabaseService.schema),
          });
        }
        const descEntities = [...(existingEntities || [])].sort(
          (a, b) =>
            Number(b.metadata_json?.chapterNumber ?? b.first_chapter_number) -
            Number(a.metadata_json?.chapterNumber ?? a.first_chapter_number)
        );
        for (const ent of descEntities) {
          const nextFirst = Number(ent.first_chapter_number) + shiftOffset;
          let nextName = ent.name;
          if (ent.entity_type === 'setting') {
            const m = String(ent.name || '').match(/^Chapter (\d+) Setting$/i);
            if (m) nextName = `Chapter ${Number.parseInt(m[1], 10) + shiftOffset} Setting`;
          } else if (ent.entity_type === 'plot_scene') {
            const m = String(ent.name || '').match(/^Chapter (\d+) Plot Scene$/i);
            if (m) nextName = `Chapter ${Number.parseInt(m[1], 10) + shiftOffset} Plot Scene`;
          } else if (ent.entity_type === 'character_variant') {
            const m = String(ent.name || '').match(/^(.+) \(Ch\. (\d+)\+\)$/);
            if (m) nextName = `${m[1]} (Ch. ${Number.parseInt(m[2], 10) + shiftOffset}+)`;
          }

          const meta =
            ent.metadata_json && typeof ent.metadata_json === 'object' ? { ...ent.metadata_json } : {};
          if (Number.isFinite(Number(meta.chapterNumber))) {
            const oldChNum = Number(meta.chapterNumber);
            meta.chapterNumber = oldChNum + shiftOffset;
            if (shiftedTitleByOldNum.has(oldChNum)) {
              meta.chapterTitle = shiftedTitleByOldNum.get(oldChNum);
            }
          }
          if (Number.isFinite(Number(meta.effectiveFromChapter))) {
            meta.effectiveFromChapter = Number(meta.effectiveFromChapter) + shiftOffset;
          }
          if (Array.isArray(meta.appearances)) {
            meta.appearances = meta.appearances.map((n) => Number(n) + shiftOffset);
          }
          if (meta.chapterSynopses) {
            meta.chapterSynopses = shiftNumericKeysObj(meta.chapterSynopses);
          }
          if (meta.chapterNotes) {
            meta.chapterNotes = shiftNumericKeysObj(meta.chapterNotes);
          }
          if (Array.isArray(meta.additionalNames)) {
            meta.additionalNames = shiftAdditionalNamesChapters(meta.additionalNames);
          }
          if (meta.traitFirstChapters && typeof meta.traitFirstChapters === 'object') {
            const nextTraitMap = {};
            for (const [k, v] of Object.entries(meta.traitFirstChapters)) {
              const num = Number(v);
              nextTraitMap[k] = Number.isFinite(num) ? num + shiftOffset : v;
            }
            meta.traitFirstChapters = nextTraitMap;
          }

          const { error: shiftEntErr } = await db
            .from('entities')
            .update({
              first_chapter_number: nextFirst,
              ...(nextName !== ent.name ? { name: nextName } : {}),
              metadata_json: meta,
            })
            .eq('id', ent.id);
          if (shiftEntErr) {
            return res.status(500).json({
              error: formatSupabaseError(shiftEntErr, supabaseService.schema),
            });
          }
        }

        // 4. Insert the new chapters at 1..shiftOffset
        const frontRows = cleaned.map((ch, idx) => ({
          book_id: bookId,
          chapter_number: idx + 1,
          title: ch.title || `Chapter ${idx + 1}`,
          raw_text: ch.raw_text,
          status: 'pending',
        }));

        const { data: insertedChapters, error: insertErr } = await db
          .from('chapters')
          .insert(frontRows)
          .select('*')
          .order('chapter_number', { ascending: true });

        if (insertErr) {
          return res.status(500).json({
            error: formatSupabaseError(insertErr, supabaseService.schema),
          });
        }

        const [
          { data: allChapters },
          { data: allEntities },
          { data: allPlotCells },
        ] = await Promise.all([
          fetchAllRows(() =>
            db
              .from('chapters')
              .select('*')
              .eq('book_id', bookId)
              .order('chapter_number', { ascending: true })
              .order('id', { ascending: true })
          ),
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

        return res.status(201).json({
          position: 'front',
          chapters: insertedChapters || [],
          allChapters: allChapters || [],
          entities: allEntities || [],
          plotGridCells: allPlotCells || [],
        });
      }

      const maxNumber =
        existingChapters && existingChapters.length > 0
          ? Number(existingChapters[existingChapters.length - 1].chapter_number) || 0
          : 0;

      const rowsToInsert = cleaned.map((ch, idx) => {
        const chapterNumber = maxNumber + idx + 1;
        return {
          book_id: bookId,
          chapter_number: chapterNumber,
          title: ch.title || `Chapter ${chapterNumber}`,
          raw_text: ch.raw_text,
          status: 'pending',
        };
      });

      const { data: insertedChapters, error: insertErr } = await db
        .from('chapters')
        .insert(rowsToInsert)
        .select('*')
        .order('chapter_number', { ascending: true });

      if (insertErr) {
        return res.status(500).json({
          error: formatSupabaseError(insertErr, supabaseService.schema),
        });
      }

      res.status(201).json({
        position: 'end',
        chapters: insertedChapters || [],
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/books/:bookId/chapters/:chapterId — Rename or edit chapter text
  router.patch('/:bookId/chapters/:chapterId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId, chapterId } = req.params;
      const updates = {};

      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim();
      }
      if (typeof req.body?.raw_text === 'string' && req.body.raw_text.trim()) {
        updates.raw_text = req.body.raw_text.trim();
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'Provide a valid title or raw_text to update.' });
      }

      const { data: chapter, error } = await db
        .from('chapters')
        .update(updates)
        .eq('id', chapterId)
        .eq('book_id', bookId)
        .select('*')
        .single();

      if (error || !chapter) {
        return res.status(404).json({
          error: error ? formatSupabaseError(error, supabaseService.schema) : 'Chapter not found.',
        });
      }

      res.json({ chapter });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/books/:bookId/chapters — Bulk delete chapters (e.g. ?status=pending)
  router.delete('/:bookId/chapters', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;
      const statusFilter = typeof req.query?.status === 'string' ? req.query.status.trim() : '';

      let query = db.from('chapters').delete().eq('book_id', bookId);
      if (statusFilter) {
        query = query.eq('status', statusFilter);
      }

      const { data: deletedRows, error } = await query.select('id, chapter_number');
      if (error) {
        return res.status(500).json({
          error: formatSupabaseError(error, supabaseService.schema),
        });
      }

      const remainingRes = await db
        .from('chapters')
        .select('*')
        .eq('book_id', bookId)
        .order('chapter_number', { ascending: true });

      if (remainingRes.error) {
        return res.status(500).json({
          error: formatSupabaseError(remainingRes.error, supabaseService.schema),
        });
      }

      res.json({
        deletedCount: (deletedRows || []).length,
        chapters: remainingRes.data || [],
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/books/:bookId/chapters/:chapterId — Delete a single chapter
  router.delete('/:bookId/chapters/:chapterId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId, chapterId } = req.params;

      const { data: deleted, error } = await db
        .from('chapters')
        .delete()
        .eq('id', chapterId)
        .eq('book_id', bookId)
        .select('id, chapter_number')
        .single();

      if (error || !deleted) {
        return res.status(404).json({
          error: error ? formatSupabaseError(error, supabaseService.schema) : 'Chapter not found.',
        });
      }

      // Clean up any plot_grid_cells tied to that chapter number
      await db
        .from('plot_grid_cells')
        .delete()
        .eq('book_id', bookId)
        .eq('chapter_number', deleted.chapter_number);

      res.json({ deleted: true, chapterId: deleted.id });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/books/:bookId — Delete book, cascading rows, and storage assets
  router.delete('/:bookId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;

      const { error } = await db.from('books').delete().eq('id', bookId);
      if (error) {
        return res.status(500).json({
          error: formatSupabaseError(error, supabaseService.schema),
        });
      }

      await supabaseService.deleteBookAssets(bookId);
      res.json({ deleted: true, bookId });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
