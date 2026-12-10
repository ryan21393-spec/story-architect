import { Router } from 'express';
import { fetchAllRows, formatSupabaseError } from '../services/supabase.js';
import { DEFAULT_ROLLING_STATE, sanitizeRollingState } from '../services/rollingState.js';

export function createBooksRouter({ supabaseService }) {
  const router = Router();

  // GET /api/books — Bookshelf listing with chapter progress counts
  router.get('/', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();

      const { data: books, error: booksError } = await db
        .from('books')
        .select('id, title, author, rolling_state, created_at')
        .order('created_at', { ascending: false });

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
      const { title, author = '', chapters } = req.body || {};

      if (!title || typeof title !== 'string' || !title.trim()) {
        return res.status(400).json({ error: 'Book title is required.' });
      }
      if (!Array.isArray(chapters) || chapters.length === 0) {
        return res.status(400).json({ error: 'At least one chapter is required.' });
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

      const { data: book, error: bookError } = await db
        .from('books')
        .insert({
          title: title.trim(),
          author: String(author || '').trim() || null,
          rolling_state: DEFAULT_ROLLING_STATE,
        })
        .select('*')
        .single();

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
          rolling_state: sanitizeRollingState(book.rolling_state),
        },
        chapters: insertedChapters || [],
        entities: [],
        plotGridCells: [],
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

      res.json({
        book: {
          ...book,
          rolling_state: sanitizeRollingState(book.rolling_state),
        },
        chapters: chapters || [],
        entities: entities || [],
        plotGridCells: plotGridCells || [],
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/books/:bookId — Update book title, author, or add a Plot Grid subplot column
  router.patch('/:bookId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { bookId } = req.params;
      const updates = {};

      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim();
      }
      if (typeof req.body?.author === 'string') {
        updates.author = req.body.author.trim() || null;
      }

      const addSubplotColumn =
        typeof req.body?.addSubplotColumn === 'string' ? req.body.addSubplotColumn.trim() : '';

      if (!addSubplotColumn && Object.keys(updates).length === 0) {
        return res.status(400).json({
          error: 'Provide a valid title, author, or subplot column to update.',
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

      const { data: book, error } = await db
        .from('books')
        .update(updates)
        .eq('id', bookId)
        .select('*')
        .single();

      if (error || !book) {
        return res.status(404).json({
          error: error ? formatSupabaseError(error, supabaseService.schema) : 'Book not found.',
        });
      }

      res.json({
        book: {
          ...book,
          rolling_state: sanitizeRollingState(book.rolling_state),
        },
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
