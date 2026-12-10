import { Router } from 'express';
import { fetchAllRows, formatSupabaseError } from '../services/supabase.js';
import { buildRollingStateFromChapters, sanitizeRollingState } from '../services/rollingState.js';

const VALID_PERSONAS = new Set(['olivia', 'chuck']);
const VALID_ACTIONS = new Set(['outline', 'draft_intake', 'heavy_editing', 'what_if_branch']);

function isAllowedAppsScriptUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.startsWith('/macros/')
    );
  } catch {
    return false;
  }
}

export function createWorkshopRouter({
  supabaseService,
  geminiService,
  config = {},
  fetchImpl = globalThis.fetch,
}) {
  const router = Router();

  // GET /api/workshop/notes?bookId=...
  router.get('/notes', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const bookId = String(req.query?.bookId || '').trim();
      if (!bookId) {
        return res.status(400).json({ error: 'bookId query parameter is required.' });
      }

      const { data: notes, error } = await fetchAllRows(() =>
        db
          .from('workshop_notes')
          .select('*')
          .eq('book_id', bookId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
      );

      if (error) {
        return res.status(500).json({
          error: formatSupabaseError(error, supabaseService.schema),
        });
      }

      res.json({ notes: notes || [] });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/workshop/notes — Save a generated Workshop Architect note
  router.post('/notes', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const {
        bookId,
        chapterId = null,
        persona,
        actionType,
        title,
        inputPayload = {},
        outputMarkdown,
      } = req.body || {};

      if (!bookId) {
        return res.status(400).json({ error: 'bookId is required.' });
      }
      if (!VALID_PERSONAS.has(persona)) {
        return res.status(400).json({ error: 'persona must be "olivia" or "chuck".' });
      }
      if (!VALID_ACTIONS.has(actionType)) {
        return res.status(400).json({
          error: 'actionType must be outline, draft_intake, heavy_editing, or what_if_branch.',
        });
      }
      const cleanTitle = String(title || '').trim();
      const cleanMarkdown = String(outputMarkdown || '').trim();
      if (!cleanTitle || !cleanMarkdown) {
        return res.status(400).json({ error: 'title and outputMarkdown are required.' });
      }

      const { data: note, error } = await db
        .from('workshop_notes')
        .insert({
          book_id: bookId,
          chapter_id: chapterId || null,
          persona,
          action_type: actionType,
          title: cleanTitle,
          input_payload: inputPayload && typeof inputPayload === 'object' ? inputPayload : {},
          output_markdown: cleanMarkdown,
        })
        .select('*')
        .single();

      if (error) {
        return res.status(500).json({
          error: formatSupabaseError(error, supabaseService.schema),
        });
      }

      res.status(201).json({ note });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/workshop/notes/:noteId — Edit title or markdown of a Workshop note
  router.patch('/notes/:noteId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { noteId } = req.params;
      const updates = {};

      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim();
      }
      if (typeof req.body?.outputMarkdown === 'string' && req.body.outputMarkdown.trim()) {
        updates.output_markdown = req.body.outputMarkdown.trim();
      }
      if (req.body?.chapterId !== undefined) {
        updates.chapter_id = req.body.chapterId || null;
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({
          error: 'Provide a valid title, outputMarkdown, or chapterId to update.',
        });
      }

      updates.updated_at = new Date().toISOString();

      const { data: note, error } = await db
        .from('workshop_notes')
        .update(updates)
        .eq('id', noteId)
        .select('*')
        .single();

      if (error || !note) {
        return res.status(404).json({
          error: error ? formatSupabaseError(error, supabaseService.schema) : 'Workshop note not found.',
        });
      }

      res.json({ note });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/workshop/notes/:noteId
  router.delete('/notes/:noteId', async (req, res, next) => {
    try {
      const db = supabaseService.requireClient();
      const { noteId } = req.params;

      const { data: deleted, error } = await db
        .from('workshop_notes')
        .delete()
        .eq('id', noteId)
        .select('id')
        .single();

      if (error || !deleted) {
        return res.status(404).json({
          error: error ? formatSupabaseError(error, supabaseService.schema) : 'Workshop note not found.',
        });
      }

      res.json({ deleted: true, noteId: deleted.id });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/workshop/generate — Invoke Olivia (Novel Architect) or Chuck (Fight Architect)
  router.post('/generate', async (req, res, next) => {
    try {
      const {
        bookId,
        chapterId = null,
        persona = 'olivia',
        actionType = 'outline',
        userPrompt = '',
        draftText = '',
        winnerCharacterId = null,
        opponentCharacterId = null,
        opponentCustomPowers = '',
      } = req.body || {};

      if (!bookId) {
        return res.status(400).json({ error: 'bookId is required.' });
      }
      if (!VALID_PERSONAS.has(persona)) {
        return res.status(400).json({ error: 'persona must be "olivia" or "chuck".' });
      }
      if (!VALID_ACTIONS.has(actionType)) {
        return res.status(400).json({
          error: 'actionType must be outline, draft_intake, heavy_editing, or what_if_branch.',
        });
      }

      const cleanPrompt = String(userPrompt || '').trim();
      const cleanDraft = String(draftText || '').trim();
      const cleanCustomPowers = String(opponentCustomPowers || '').trim();

      if (!cleanPrompt && !cleanDraft && !(persona === 'chuck' && winnerCharacterId && opponentCharacterId)) {
        return res.status(400).json({
          error: 'Provide a scene/conflict prompt or paste draft text.',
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
          error: bookErr ? formatSupabaseError(bookErr, supabaseService.schema) : 'Book not found.',
        });
      }

      const [
        { data: allChapters, error: chapErr },
        { data: allEntities, error: entErr },
        { data: existingNotes, error: notesErr },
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
            .from('workshop_notes')
            .select('*')
            .eq('book_id', bookId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
        ),
      ]);

      if (chapErr || entErr) {
        return res.status(500).json({
          error: formatSupabaseError(chapErr || entErr, supabaseService.schema),
        });
      }
      if (notesErr && notesErr.code !== '42P01') {
        return res.status(500).json({
          error: formatSupabaseError(notesErr, supabaseService.schema),
        });
      }

      const targetChapter = chapterId
        ? (allChapters || []).find((ch) => ch.id === chapterId) || null
        : null;
      const scopeChapterNum = targetChapter
        ? Number(targetChapter.chapter_number)
        : Number.MAX_SAFE_INTEGER;

      const priorCompleted = (allChapters || []).filter(
        (ch) =>
          Number(ch.chapter_number) <= scopeChapterNum &&
          ch.status === 'completed' &&
          ch.analysis_json
      );
      const rollingState =
        priorCompleted.length > 0
          ? buildRollingStateFromChapters(priorCompleted)
          : sanitizeRollingState(book.rolling_state);

      const priorChapters = (allChapters || []).filter((ch) =>
        targetChapter ? Number(ch.chapter_number) < scopeChapterNum : true
      );

      const characterEntities = (allEntities || []).filter(
        (ent) =>
          ent.entity_type === 'character' &&
          Number(ent.first_chapter_number) <= scopeChapterNum
      );

      const winnerCharacter = winnerCharacterId
        ? characterEntities.find((c) => c.id === winnerCharacterId) || null
        : null;
      const opponentCharacter = opponentCharacterId
        ? characterEntities.find((c) => c.id === opponentCharacterId) || null
        : null;

      const { markdown } = await geminiService.generateWorkshopArchitecture({
        persona,
        actionType,
        bookTitle: book.title,
        author: book.author,
        bookMode: book.mode || 'workshop',
        parentBookId: book.parent_book_id || null,
        forkChapterNumber: book.fork_chapter_number || null,
        targetChapter,
        priorChapters,
        rollingState,
        characterEntities,
        existingWorkshopNotes: existingNotes || [],
        userPrompt: cleanPrompt,
        draftText: cleanDraft,
        winnerCharacter,
        opponentCharacter,
        opponentCustomPowers: cleanCustomPowers,
      });

      const personaLabel = persona === 'chuck' ? 'Chuck (Fight)' : 'Olivia (Architect)';
      const chapterTag = targetChapter ? `Ch. ${targetChapter.chapter_number}` : 'Book Workshop';
      const suggestedTitle =
        persona === 'chuck' && winnerCharacter && opponentCharacter
          ? `${personaLabel}: ${winnerCharacter.name} vs ${opponentCharacter.name} (${chapterTag})`
          : `${personaLabel} — ${chapterTag}`;

      res.json({
        outputMarkdown: markdown,
        persona,
        actionType,
        chapterId: targetChapter?.id || null,
        suggestedTitle,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/workshop/export-google-doc — Forward note to configured Google Apps Script Web App to create a pre-filled Google Doc
  router.post('/export-google-doc', async (req, res, next) => {
    try {
      const {
        bookTitle = '',
        chapterLabel = '',
        persona = '',
        noteTitle = 'Workshop Note',
        markdownContent = '',
        appsScriptUrl = '',
      } = req.body || {};

      const cleanMarkdown = String(markdownContent || '').trim();
      if (!cleanMarkdown) {
        return res.status(400).json({ error: 'markdownContent is required.' });
      }

      const targetUrl = String(config?.googleAppsScriptUrl || appsScriptUrl || '').trim();
      if (!targetUrl) {
        return res.status(400).json({
          error: 'No Google Apps Script Web App URL configured.',
        });
      }
      if (!isAllowedAppsScriptUrl(targetUrl)) {
        return res.status(400).json({
          error: 'Apps Script URL must start with https://script.google.com/macros/.',
        });
      }
      if (/\/dev(?:$|\?)/i.test(targetUrl)) {
        return res.status(400).json({
          error:
            'That looks like a /dev test URL. Open Deploy → Manage deployments and copy the Web app URL ending in /exec.',
        });
      }

      const documentTitle = [bookTitle, chapterLabel, noteTitle]
        .map((p) => String(p || '').trim())
        .filter(Boolean)
        .join(' - ') || 'Workshop Note';

      const upstream = await fetchImpl(targetUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: documentTitle,
          noteTitle: String(noteTitle || '').trim() || 'Workshop Note',
          bookTitle: String(bookTitle || '').trim(),
          chapterLabel: String(chapterLabel || '').trim(),
          persona: String(persona || '').trim(),
          markdownContent: cleanMarkdown,
        }),
      });

      const rawText = await upstream.text();
      let payload = null;
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = null;
      }

      if (!upstream.ok || !payload?.url || !String(payload.url).startsWith('https://docs.google.com/')) {
        return res.status(502).json({
          error:
            payload?.error ||
            `Google Apps Script returned an unexpected response (${upstream.status}). Check that your deployment allows "Anyone" access.`,
        });
      }

      res.json({
        id: payload.id || null,
        url: payload.url,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
