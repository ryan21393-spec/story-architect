import { Router } from 'express';
import { formatSupabaseError } from '../services/supabase.js';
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
          db
            .from('chapters')
            .select('id, book_id, chapter_number, status')
            .in('book_id', bookIds),
          db
            .from('entities')
            .select('id, book_id, entity_type, image_url')
            .in('book_id', bookIds),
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
        db
          .from('chapters')
          .select('*')
          .eq('book_id', bookId)
          .order('chapter_number', { ascending: true }),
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

  // PATCH /api/books/:bookId — Update book title or author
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

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'Provide a valid title or author to update.' });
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

      res.json({ book });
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
