import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookMarked,
  BookOpen,
  Check,
  Download,
  GitBranch,
  Grid3X3,
  Layers,
  Loader2,
  Lock,
  Menu,
  NotebookPen,
  Sparkles,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { api } from './utils/api.js';
import { Sidebar } from './components/Sidebar.jsx';
import { AddChapterModal } from './components/AddChapterModal.jsx';
import { ManageChaptersModal } from './components/ManageChaptersModal.jsx';
import ForkWhatIfModal from './components/ForkWhatIfModal.jsx';
import WorkshopArchitectDrawer from './components/WorkshopArchitectDrawer.jsx';
import GoogleDocsConfigModal from './components/GoogleDocsConfigModal.jsx';
import ImageGenUnlockModal from './components/ImageGenUnlockModal.jsx';
import BulkUploadImagesModal from './components/BulkUploadImagesModal.jsx';
import BookSettingsModal from './components/BookSettingsModal.jsx';
import {
  hasDirectGoogleDocsIntegration,
  setRuntimeAppsScriptConfigured,
  setRuntimeGoogleClientId,
} from './utils/openInGoogleDocs.ts';
import {
  downloadBookImagePromptsJson,
  getStoredImageGenPassword,
  isEntityMissingImage,
  setStoredImageGenPassword,
} from './utils/imagePrompts.js';
import {
  extractExistingSeriesNames,
  formatSeriesOrderBadge,
} from './utils/bookSeries.js';
import { runImageBatchQueue } from './utils/bulkImageMatcher.js';
import { BookshelfView } from './views/BookshelfView.jsx';
import { UploadView } from './views/UploadView.jsx';
import { ChapterView } from './views/ChapterView.jsx';
import { EntityIndexView } from './views/EntityIndexView.jsx';
import { PlotGridView } from './views/PlotGridView.jsx';
import WorkshopNotesView from './views/WorkshopNotesView.jsx';

export default function App() {
  const [health, setHealth] = useState(null);
  const [books, setBooks] = useState([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [booksError, setBooksError] = useState('');

  // Navigation & responsive sidebar
  const [activeView, setActiveView] = useState('bookshelf'); // bookshelf | upload | chapter | characters | world | plot-grid | workshop-notes
  const [groupBySeries, setGroupBySeries] = useState(true);
  const [selectedSeriesKey, setSelectedSeriesKey] = useState(null);
  const [bookSettingsTarget, setBookSettingsTarget] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAddChapterModal, setShowAddChapterModal] = useState(false);
  const [showManageChaptersModal, setShowManageChaptersModal] = useState(false);
  const [showGoogleDocsConfigModal, setShowGoogleDocsConfigModal] = useState(false);
  const [showUnlockAiModal, setShowUnlockAiModal] = useState(false);
  const [imageGenPassword, setImageGenPassword] = useState(() => getStoredImageGenPassword());
  const [exportingPromptsTarget, setExportingPromptsTarget] = useState(null);
  const [loadingBulkUploadBookId, setLoadingBulkUploadBookId] = useState(null);
  const [bulkUploadTarget, setBulkUploadTarget] = useState(null);
  const [clipboardToast, setClipboardToast] = useState('');
  const [googleDocsConfigured, setGoogleDocsConfigured] = useState(() =>
    hasDirectGoogleDocsIntegration()
  );

  const existingSeriesNames = useMemo(() => extractExistingSeriesNames(books), [books]);

  // Active book state
  const [activeBook, setActiveBook] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [entities, setEntities] = useState([]);
  const [plotGridCells, setPlotGridCells] = useState([]);
  const [workshopNotes, setWorkshopNotes] = useState([]);
  const [selectedChapterId, setSelectedChapterId] = useState(null);
  const [loadingBookDetail, setLoadingBookDetail] = useState(false);

  // Workshop & What-If state
  const [workshopDrawerOpen, setWorkshopDrawerOpen] = useState(false);
  const [forkModalChapter, setForkModalChapter] = useState(null);
  const [forkingBook, setForkingBook] = useState(false);
  const [forkError, setForkError] = useState('');

  // Sequential chapter analysis runner
  const [isAnalyzingSequential, setIsAnalyzingSequential] = useState(false);
  const [analyzingChapterNumber, setAnalyzingChapterNumber] = useState(null);
  const [analysisError, setAnalysisError] = useState('');
  const stopRunnerRef = useRef(false);

  // Per-entity image generation / upload / lock busy tracking
  const [busyImageIds, setBusyImageIds] = useState(() => new Set());
  const [uploadingImageIds, setUploadingImageIds] = useState(() => new Set());
  const [lockingImageIds, setLockingImageIds] = useState(() => new Set());
  const [batchImageProgress, setBatchImageProgress] = useState(null);
  const batchGenAbortRef = useRef(null);

  const loadBookshelf = useCallback(async () => {
    setLoadingBooks(true);
    setBooksError('');
    try {
      const [healthRes, booksRes] = await Promise.all([
        api.getHealth().catch(() => null),
        api.listBooks().catch((err) => ({ __error: err.message })),
      ]);
      if (healthRes) {
        setHealth(healthRes);
        setRuntimeGoogleClientId(healthRes.googleClientId || '');
        setRuntimeAppsScriptConfigured(Boolean(healthRes.googleAppsScriptConfigured));
        setGoogleDocsConfigured(hasDirectGoogleDocsIntegration());
      }
      if (booksRes?.__error) {
        setBooks([]);
        if (!healthRes || (healthRes.missingEnvVars || []).length === 0) {
          setBooksError(booksRes.__error);
        }
      } else {
        setBooks(booksRes?.books || []);
      }
    } finally {
      setLoadingBooks(false);
    }
  }, []);

  useEffect(() => {
    loadBookshelf();
  }, [loadBookshelf]);

  const openBook = useCallback(async (bookId) => {
    stopRunnerRef.current = true;
    setIsAnalyzingSequential(false);
    setAnalysisError('');
    setForkModalChapter(null);
    setForkError('');
    setLoadingBookDetail(true);
    try {
      const data = await api.getBook(bookId);
      setActiveBook(data.book);
      setChapters(data.chapters || []);
      setEntities(data.entities || []);
      setPlotGridCells(data.plotGridCells || []);
      setWorkshopNotes(data.workshopNotes || []);
      setWorkshopDrawerOpen(false);
      setSelectedChapterId(data.chapters?.[0]?.id || null);
      setActiveView('chapter');
    } catch (err) {
      setBooksError(err.message || 'Could not open book.');
    } finally {
      setLoadingBookDetail(false);
    }
  }, []);

  const handleBookSaved = async (payload) => {
    const data = await api.createBook(payload);
    setActiveBook(data.book);
    setChapters(data.chapters || []);
    setEntities(data.entities || []);
    setPlotGridCells(data.plotGridCells || []);
    setWorkshopNotes(data.workshopNotes || []);
    setWorkshopDrawerOpen(data.book?.mode === 'workshop');
    setSelectedChapterId(data.chapters?.[0]?.id || null);
    setActiveView('chapter');
    loadBookshelf();
  };

  const handleDeleteBook = async (bookId) => {
    try {
      await api.deleteBook(bookId);
      if (activeBook?.id === bookId) {
        setActiveBook(null);
        setChapters([]);
        setEntities([]);
        setPlotGridCells([]);
        setWorkshopNotes([]);
        setWorkshopDrawerOpen(false);
        setSelectedChapterId(null);
        setActiveView('bookshelf');
      }
      await loadBookshelf();
    } catch (err) {
      setBooksError(err.message || 'Failed to delete book.');
    }
  };

  const applyChapterAnalysisResponse = useCallback((result) => {
    if (!result?.chapter) return;
    setChapters((prev) =>
      prev.map((ch) => (ch.id === result.chapter.id ? result.chapter : ch))
    );
    if (result.rollingState) {
      setActiveBook((prev) => (prev ? { ...prev, rolling_state: result.rollingState } : prev));
    }
    if (Array.isArray(result.entities)) {
      setEntities(result.entities);
    }
    if (Array.isArray(result.plotGridCells)) {
      setPlotGridCells(result.plotGridCells);
    }
  }, []);

  const runSequentialQueue = useCallback(
    async (bookId, queue) => {
      if (!bookId || queue.length === 0 || isAnalyzingSequential) return;

      stopRunnerRef.current = false;
      setIsAnalyzingSequential(true);
      setAnalysisError('');

      for (const target of queue) {
        if (stopRunnerRef.current) break;
        setAnalyzingChapterNumber(target.chapter_number);
        setChapters((prev) =>
          prev.map((ch) => (ch.id === target.id ? { ...ch, status: 'analyzing' } : ch))
        );

        try {
          const result = await api.analyzeChapter({
            bookId,
            chapterId: target.id,
          });
          applyChapterAnalysisResponse(result);
        } catch (err) {
          setChapters((prev) =>
            prev.map((ch) => (ch.id === target.id ? { ...ch, status: 'error' } : ch))
          );
          setAnalysisError(
            `Paused on Section ${target.chapter_number}: ${err.message}. You can resume or retry.`
          );
          break;
        }
      }

      setIsAnalyzingSequential(false);
      setAnalyzingChapterNumber(null);
      loadBookshelf();
    },
    [isAnalyzingSequential, applyChapterAnalysisResponse, loadBookshelf]
  );

  const handleAnalyzeSingleChapter = useCallback(
    async (targetChapter) => {
      if (!activeBook?.id || !targetChapter?.id) return;
      setAnalysisError('');
      setAnalyzingChapterNumber(targetChapter.chapter_number);
      setChapters((prev) =>
        prev.map((ch) => (ch.id === targetChapter.id ? { ...ch, status: 'analyzing' } : ch))
      );

      try {
        const result = await api.analyzeChapter({
          bookId: activeBook.id,
          chapterId: targetChapter.id,
        });
        applyChapterAnalysisResponse(result);
        loadBookshelf();
      } catch (err) {
        setChapters((prev) =>
          prev.map((ch) => (ch.id === targetChapter.id ? { ...ch, status: 'error' } : ch))
        );
        setAnalysisError(`Section ${targetChapter.chapter_number}: ${err.message}`);
      } finally {
        setAnalyzingChapterNumber(null);
      }
    },
    [activeBook?.id, applyChapterAnalysisResponse, loadBookshelf]
  );

  const handleStartSequentialAnalysis = useCallback(async () => {
    if (!activeBook?.id || isAnalyzingSequential) return;
    const queue = chapters
      .filter((ch) => ch.status !== 'completed')
      .sort((a, b) => a.chapter_number - b.chapter_number);

    await runSequentialQueue(activeBook.id, queue);
  }, [activeBook?.id, chapters, isAnalyzingSequential, runSequentialQueue]);

  const handleReanalyzeAll = useCallback(async () => {
    if (!activeBook?.id || isAnalyzingSequential) return;
    const queue = [...chapters].sort((a, b) => a.chapter_number - b.chapter_number);
    await runSequentialQueue(activeBook.id, queue);
  }, [activeBook?.id, chapters, isAnalyzingSequential, runSequentialQueue]);

  const handleScanPlotGridCell = useCallback(
    async ({ chapterId, plotColumnName }) => {
      if (!activeBook?.id || !chapterId || !plotColumnName) {
        throw new Error('Missing chapter or plot thread information.');
      }
      const result = await api.scanPlotGridCell({
        bookId: activeBook.id,
        chapterId,
        plotColumnName,
      });
      if (Array.isArray(result.plotGridCells)) {
        setPlotGridCells(result.plotGridCells);
      }
      if (result.chapter?.id) {
        setChapters((prev) =>
          prev.map((ch) => (ch.id === result.chapter.id ? result.chapter : ch))
        );
      }
      if (result.rollingState) {
        setActiveBook((prev) => (prev ? { ...prev, rolling_state: result.rollingState } : prev));
      }
      return result;
    },
    [activeBook?.id]
  );

  const handleAddSubplotColumn = useCallback(
    async (columnName) => {
      const clean = String(columnName || '').trim();
      if (!activeBook?.id || !clean) {
        throw new Error('Subplot name is required.');
      }
      const res = await api.updateBook(activeBook.id, { addSubplotColumn: clean });
      if (res.book) {
        setActiveBook(res.book);
      }
      return res.book;
    },
    [activeBook?.id]
  );

  const handleStopSequentialAnalysis = () => {
    stopRunnerRef.current = true;
  };

  const handleAddChapters = useCallback(
    async (
      newChaptersPayload,
      { analyzeAfter = false, position = 'end', shiftChapterTitles = false } = {}
    ) => {
      if (!activeBook?.id) return;
      const data = await api.addChapters(activeBook.id, newChaptersPayload, {
        position,
        shiftChapterTitles,
      });
      const inserted = data.chapters || [];
      if (Array.isArray(data.allChapters)) {
        setChapters(data.allChapters);
      } else if (inserted.length > 0) {
        setChapters((prev) =>
          [...prev, ...inserted].sort((a, b) => a.chapter_number - b.chapter_number)
        );
      }
      if (Array.isArray(data.entities)) {
        setEntities(data.entities);
      }
      if (Array.isArray(data.plotGridCells)) {
        setPlotGridCells(data.plotGridCells);
      }
      if (inserted.length > 0) {
        setSelectedChapterId(inserted[0].id);
        setActiveView('chapter');
      }
      setShowAddChapterModal(false);
      loadBookshelf();

      if (analyzeAfter && inserted.length > 0) {
        await runSequentialQueue(activeBook.id, inserted);
      }
    },
    [activeBook?.id, loadBookshelf, runSequentialQueue]
  );

  const handleRenameBook = useCallback(async (bookId, nextTitle) => {
    const clean = String(nextTitle || '').trim();
    if (!bookId || !clean) {
      throw new Error('Book title cannot be empty.');
    }
    const res = await api.updateBook(bookId, { title: clean });
    if (res.book) {
      setBooks((prev) =>
        prev.map((b) => (b.id === res.book.id ? { ...b, title: res.book.title } : b))
      );
      setActiveBook((prev) =>
        prev && prev.id === res.book.id ? { ...prev, title: res.book.title } : prev
      );
    }
    return res.book;
  }, []);

  const handleRenameChapter = useCallback(
    async (chapterId, nextTitle) => {
      if (!activeBook?.id || !chapterId) return;
      const data = await api.updateChapter(activeBook.id, chapterId, { title: nextTitle });
      if (data.chapter) {
        setChapters((prev) =>
          prev.map((ch) => (ch.id === data.chapter.id ? data.chapter : ch))
        );
      }
    },
    [activeBook?.id]
  );

  const handleDeleteChapter = useCallback(
    async (chapterId) => {
      if (!activeBook?.id || !chapterId) return;
      await api.deleteChapter(activeBook.id, chapterId);
      setChapters((prev) => {
        const next = prev.filter((ch) => ch.id !== chapterId);
        if (selectedChapterId === chapterId) {
          setSelectedChapterId(next[0]?.id || null);
        }
        return next;
      });
      loadBookshelf();
    },
    [activeBook?.id, selectedChapterId, loadBookshelf]
  );

  const handleDeletePendingChapters = useCallback(async () => {
    if (!activeBook?.id) return;
    const res = await api.deletePendingChapters(activeBook.id);
    const remaining = res.chapters || [];
    setChapters(remaining);
    if (!remaining.some((c) => c.id === selectedChapterId)) {
      setSelectedChapterId(remaining[0]?.id || null);
    }
    loadBookshelf();
  }, [activeBook?.id, selectedChapterId, loadBookshelf]);

  const toastTimerRef = useRef(null);
  const showBriefToast = useCallback((message) => {
    setClipboardToast(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setClipboardToast('');
    }, 3500);
  }, []);

  const handleSaveBookSettings = useCallback(
    async (bookId, updates) => {
      const res = await api.updateBook(bookId, updates);
      if (res.book) {
        setBooks((prev) =>
          prev.map((b) =>
            b.id === res.book.id
              ? {
                  ...b,
                  title: res.book.title,
                  author: res.book.author,
                  series_name: res.book.series_name,
                  series_order: res.book.series_order,
                }
              : b
          )
        );
        setActiveBook((prev) =>
          prev && prev.id === res.book.id
            ? {
                ...prev,
                title: res.book.title,
                author: res.book.author,
                series_name: res.book.series_name,
                series_order: res.book.series_order,
              }
            : prev
        );
        showBriefToast(`Saved settings for "${res.book.title}".`);
      }
      return res.book;
    },
    [showBriefToast]
  );

  const handleUnlockAiImageGen = useCallback(
    async (password) => {
      await api.verifyImageGenPassword(password);
      setStoredImageGenPassword(password);
      setImageGenPassword(password);
      showBriefToast('AI image generation unlocked for this session.');
    },
    [showBriefToast]
  );

  const handleLockAiImageGen = useCallback(() => {
    setStoredImageGenPassword('');
    setImageGenPassword('');
    showBriefToast('AI image generation locked.');
  }, [showBriefToast]);

  const handleExportActiveBookPrompts = useCallback(
    (onlyMissingImages = true) => {
      if (!activeBook) return;
      const onlyMissing = onlyMissingImages !== false;
      const result = downloadBookImagePromptsJson({
        bookTitle: activeBook.title,
        entities,
        onlyMissingImages: onlyMissing,
      });
      if (result.count === 0) {
        showBriefToast(
          onlyMissing
            ? `All ${entities.length} entities already have images. Use "Export All Prompts (JSON)" to regenerate from scratch.`
            : 'No entities available to export.'
        );
        return;
      }
      showBriefToast(
        `Exported ${result.count} ${onlyMissing ? 'missing ' : ''}image prompt${result.count === 1 ? '' : 's'} to ${result.filename}`
      );
    },
    [activeBook, entities, showBriefToast]
  );

  const handleExportBookPrompts = useCallback(
    async (book, onlyMissingImages = true) => {
      if (!book?.id) return;
      const onlyMissing = onlyMissingImages !== false;
      setExportingPromptsTarget({ bookId: book.id, onlyMissingImages: onlyMissing });
      try {
        const data = await api.getBook(book.id);
        const bookEntities = data?.entities || [];
        const result = downloadBookImagePromptsJson({
          bookTitle: data?.book?.title || book.title,
          entities: bookEntities,
          onlyMissingImages: onlyMissing,
        });
        if (result.count === 0) {
          showBriefToast(
            onlyMissing
              ? `All ${bookEntities.length} entities in "${book.title}" already have images. Use "Export All Prompts (JSON)" to export everything.`
              : `No entities found in "${book.title}" to export.`
          );
          return;
        }
        showBriefToast(
          `Exported ${result.count} ${onlyMissing ? 'missing ' : ''}image prompt${result.count === 1 ? '' : 's'} to ${result.filename}`
        );
      } catch (err) {
        setBooksError(err.message || 'Failed to export image prompts.');
      } finally {
        setExportingPromptsTarget((prev) => (prev?.bookId === book.id ? null : prev));
      }
    },
    [showBriefToast]
  );

  const handleOpenBulkUploadActiveBook = useCallback(() => {
    if (!activeBook) return;
    setBulkUploadTarget({ book: activeBook, entities });
  }, [activeBook, entities]);

  const handleOpenBulkUploadForBook = useCallback(async (book) => {
    if (!book?.id) return;
    setLoadingBulkUploadBookId(book.id);
    try {
      const data = await api.getBook(book.id);
      setBulkUploadTarget({
        book: data?.book || book,
        entities: data?.entities || [],
      });
    } catch (err) {
      setBooksError(err.message || 'Failed to load book entities for bulk upload.');
    } finally {
      setLoadingBulkUploadBookId((prev) => (prev === book.id ? null : prev));
    }
  }, []);

  const handleBulkBatchComplete = useCallback(
    ({ uploadedCount, failedCount, cancelled }) => {
      if (uploadedCount > 0) {
        loadBookshelf();
        if (cancelled) {
          showBriefToast(
            `Upload cancelled — ${uploadedCount} image${
              uploadedCount === 1 ? '' : 's'
            } already saved to Supabase.`
          );
        } else {
          showBriefToast(
            failedCount > 0
              ? `Bulk uploaded ${uploadedCount} images (${failedCount} failed).`
              : `Bulk uploaded ${uploadedCount} image${uploadedCount === 1 ? '' : 's'}.`
          );
        }
      }
    },
    [loadBookshelf, showBriefToast]
  );

  const replaceEntitiesBatchInState = useCallback((updatedEntities = []) => {
    const valid = (updatedEntities || []).filter((e) => e?.id);
    if (valid.length === 0) return;
    const byId = new Map(valid.map((e) => [e.id, e]));

    setEntities((prev) => prev.map((e) => byId.get(e.id) || e));
    setBulkUploadTarget((prev) =>
      prev
        ? {
            ...prev,
            entities: (prev.entities || []).map((e) => byId.get(e.id) || e),
          }
        : prev
    );
  }, []);

  const replaceEntityInState = useCallback(
    (updatedEntity) => {
      if (!updatedEntity?.id) return;
      replaceEntitiesBatchInState([updatedEntity]);
    },
    [replaceEntitiesBatchInState]
  );

  const handleGenerateImage = useCallback(
    async (entityId, visualPrompt, { signal, silent = false } = {}) => {
      if (!silent) {
        setBusyImageIds((prev) => new Set(prev).add(entityId));
      }
      try {
        const res = await api.generateImage({
          entityId,
          visualPrompt,
          password: imageGenPassword,
          signal,
        });
        if (!silent) {
          replaceEntityInState(res.entity);
        }
        return res.entity;
      } catch (err) {
        if (/locked/i.test(err?.message || '') && imageGenPassword) {
          setStoredImageGenPassword('');
          setImageGenPassword('');
        }
        throw err;
      } finally {
        if (!silent) {
          setBusyImageIds((prev) => {
            const next = new Set(prev);
            next.delete(entityId);
            return next;
          });
        }
      }
    },
    [imageGenPassword, replaceEntityInState]
  );

  const handleUploadImage = useCallback(
    async (entityId, file, { signal } = {}) => {
      setUploadingImageIds((prev) => new Set(prev).add(entityId));
      try {
        const res = await api.uploadImage({ entityId, file, signal });
        replaceEntityInState(res.entity);
        return res.entity;
      } finally {
        setUploadingImageIds((prev) => {
          const next = new Set(prev);
          next.delete(entityId);
          return next;
        });
      }
    },
    [replaceEntityInState]
  );

  const handleUploadImageBatchItem = useCallback(async (entityId, file, { signal } = {}) => {
    const res = await api.uploadImage({ entityId, file, signal });
    return res.entity;
  }, []);

  const handleToggleImageLock = useCallback(
    async (entityId, locked) => {
      setLockingImageIds((prev) => new Set(prev).add(entityId));
      try {
        const res = await api.setEntityImageLock({ entityId, locked });
        replaceEntityInState(res.entity);
        return res.entity;
      } finally {
        setLockingImageIds((prev) => {
          const next = new Set(prev);
          next.delete(entityId);
          return next;
        });
      }
    },
    [replaceEntityInState]
  );

  const handleCancelBatchImageGeneration = useCallback(() => {
    batchGenAbortRef.current?.abort();
  }, []);

  const handleGenerateAllForChapter = useCallback(
    async (chapterEntities) => {
      const unlocked = chapterEntities.filter((e) => !e.metadata_json?.imageLocked);
      const missing = unlocked.filter((e) => !String(e.image_url || '').trim());
      const targets = missing.length > 0 ? missing : unlocked;
      if (targets.length === 0) return;

      batchGenAbortRef.current?.abort();
      const controller = new AbortController();
      batchGenAbortRef.current = controller;

      setBatchImageProgress({ completed: 0, total: targets.length, cancelling: false });

      const summary = await runImageBatchQueue({
        items: targets,
        batchSize: 10,
        yieldMs: 25,
        signal: controller.signal,
        processItem: (ent, signal) =>
          handleGenerateImage(ent.id, ent.visual_prompt, { signal, silent: true }),
        onProgress: ({ processed, total }) => {
          setBatchImageProgress({
            completed: processed,
            total,
            cancelling: controller.signal.aborted,
          });
        },
        onBatchComplete: ({ results }) => {
          const updated = results
            .filter((r) => r.status === 'uploaded' && r.result?.id)
            .map((r) => r.result);
          if (updated.length > 0) {
            replaceEntitiesBatchInState(updated);
          }
        },
      });

      if (batchGenAbortRef.current === controller) {
        batchGenAbortRef.current = null;
      }
      setBatchImageProgress(null);

      if (summary.cancelled) {
        showBriefToast(
          `Image generation cancelled — ${summary.succeeded} / ${summary.total} updated.`
        );
      }
    },
    [handleGenerateImage, replaceEntitiesBatchInState, showBriefToast]
  );

  const scrollToPageTop = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    document.querySelector('.main-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectView = useCallback(
    (view) => {
      if (view === 'bookshelf') {
        setSelectedSeriesKey(null);
      }
      setActiveView(view);
      scrollToPageTop();
    },
    [scrollToPageTop]
  );

  const handleSelectChapter = useCallback(
    (chapterId) => {
      setSelectedChapterId(chapterId);
      scrollToPageTop();
    },
    [scrollToPageTop]
  );

  const handleJumpToChapterNumber = (chapterNumber) => {
    const found = chapters.find((ch) => ch.chapter_number === chapterNumber);
    if (found) {
      setSelectedChapterId(found.id);
      setActiveView('chapter');
      scrollToPageTop();
    }
  };

  const handleJumpToChapterId = (chapterId) => {
    setSelectedChapterId(chapterId);
    setActiveView('chapter');
    scrollToPageTop();
  };

  const handleToggleBookMode = useCallback(
    async (nextMode) => {
      if (!activeBook?.id || activeBook.mode === nextMode) return;
      try {
        const res = await api.setBookMode({ bookId: activeBook.id, mode: nextMode });
        if (res.book) {
          setActiveBook(res.book);
          setBooks((prev) => prev.map((b) => (b.id === res.book.id ? res.book : b)));
          setWorkshopDrawerOpen(res.book.mode === 'workshop');
        }
      } catch (err) {
        setBooksError(err.message || 'Failed to update book mode.');
      }
    },
    [activeBook?.id, activeBook?.mode]
  );

  const handleOpenForkModal = useCallback((chapter) => {
    setForkError('');
    setForkModalChapter(chapter);
  }, []);

  const handleForkBook = useCallback(
    async ({ forkChapterNumber, title, whatIfPremise }) => {
      if (!activeBook?.id) return;
      setForkingBook(true);
      setForkError('');
      try {
        const data = await api.forkBook({
          bookId: activeBook.id,
          forkChapterNumber,
          title,
          whatIfPremise,
        });
        setActiveBook(data.book);
        setChapters(data.chapters || []);
        setEntities(data.entities || []);
        setPlotGridCells(data.plotGridCells || []);
        setWorkshopNotes(data.workshopNotes || []);
        setSelectedChapterId(data.chapters?.[0]?.id || null);
        setForkModalChapter(null);
        setActiveView('workshop-notes');
        setWorkshopDrawerOpen(true);
        loadBookshelf();
      } catch (err) {
        setForkError(err.message || 'Failed to create What-If Workshop branch.');
      } finally {
        setForkingBook(false);
      }
    },
    [activeBook?.id, loadBookshelf]
  );

  const handleGenerateWorkshop = useCallback((payload) => {
    return api.generateWorkshop(payload);
  }, []);

  const handleSaveWorkshopNote = useCallback(async (payload) => {
    const res = await api.createWorkshopNote(payload);
    if (res.note) {
      setWorkshopNotes((prev) => [res.note, ...prev]);
    }
    return res.note;
  }, []);

  const handleUpdateWorkshopNote = useCallback(async (payload) => {
    const res = await api.updateWorkshopNote(payload);
    if (res.note) {
      setWorkshopNotes((prev) => prev.map((n) => (n.id === res.note.id ? res.note : n)));
    }
    return res.note;
  }, []);

  const handleDeleteWorkshopNote = useCallback(async (noteId) => {
    await api.deleteWorkshopNote(noteId);
    setWorkshopNotes((prev) => prev.filter((n) => n.id !== noteId));
  }, []);

  const selectedChapter =
    chapters.find((c) => c.id === selectedChapterId) || chapters[0] || null;

  const isBookWorkspace =
    Boolean(activeBook) && activeView !== 'bookshelf' && activeView !== 'upload';

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        activeBook={activeBook}
        onRenameBook={handleRenameBook}
        chapters={chapters}
        entities={entities}
        workshopNotesCount={workshopNotes.length}
        selectedChapterId={selectedChapter?.id || null}
        onSelectChapter={handleSelectChapter}
        onOpenAddChapter={() => setShowAddChapterModal(true)}
        onOpenManageChapters={() => setShowManageChaptersModal(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-column">
        <header className="mobile-topbar">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={21} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="brand-mark" style={{ width: 28, height: 28, borderRadius: 7 }}>
              <BookMarked size={15} />
            </span>
            <span style={{ fontFamily: 'var(--font-serif)', fontWeight: 600, fontSize: '1.05rem' }}>
              {isBookWorkspace ? activeBook.title : 'Story Architect'}
            </span>
          </div>

          <div style={{ width: 34 }} />
        </header>

        {isBookWorkspace && (
          <div className="workspace-mode-bar" role="region" aria-label="Book Workspace Controls">
            <div className="workspace-mode-bar-left">
              <h2 className="workspace-book-title">{activeBook.title}</h2>
              <button
                type="button"
                id="header-edit-series-btn"
                className="workspace-series-btn"
                onClick={() => setBookSettingsTarget(activeBook)}
                title="Edit book title, author, series name, and book number"
              >
                <Layers size={14} aria-hidden="true" />
                <span>
                  {activeBook.series_name
                    ? `${activeBook.series_name}${
                        formatSeriesOrderBadge(activeBook.series_order)
                          ? ` · ${formatSeriesOrderBadge(activeBook.series_order)}`
                          : ''
                      }`
                    : 'Assign Series'}
                </span>
              </button>
              {activeBook.fork_chapter_number && (
                <span className="workspace-fork-badge">
                  <GitBranch size={14} aria-hidden="true" />
                  What-If Branch from Ch. {activeBook.fork_chapter_number}
                </span>
              )}
              <div className="workspace-quick-tabs" role="navigation" aria-label="Story views">
                <button
                  type="button"
                  id="header-tab-chapter"
                  className={`workspace-tab-btn ${activeView === 'chapter' ? 'active' : ''}`}
                  onClick={() => handleSelectView('chapter')}
                >
                  <BookOpen size={16} aria-hidden="true" />
                  <span>Chapter Outline</span>
                </button>
                <button
                  type="button"
                  id="header-tab-plot-grid"
                  className={`workspace-tab-btn ${activeView === 'plot-grid' ? 'active' : ''}`}
                  onClick={() => handleSelectView('plot-grid')}
                >
                  <Grid3X3 size={16} aria-hidden="true" />
                  <span>Plot Grid</span>
                </button>
                <button
                  type="button"
                  id="header-tab-workshop-notes"
                  className={`workspace-tab-btn ${activeView === 'workshop-notes' ? 'active' : ''}`}
                  onClick={() => handleSelectView('workshop-notes')}
                >
                  <NotebookPen size={16} aria-hidden="true" />
                  <span>Workshop Notes</span>
                  {workshopNotes.length > 0 && (
                    <span className="workspace-tab-count">{workshopNotes.length}</span>
                  )}
                </button>
              </div>
            </div>

            <div className="workspace-mode-bar-right">
              <div className="mode-toggle-group" role="group" aria-label="Book Mode">
                <button
                  type="button"
                  id="mode-toggle-archive"
                  className={`mode-toggle-btn ${activeBook.mode !== 'workshop' ? 'active' : ''}`}
                  aria-pressed={activeBook.mode !== 'workshop'}
                  onClick={() => handleToggleBookMode('archive')}
                >
                  <Archive size={16} aria-hidden="true" />
                  <span>Archive</span>
                </button>
                <button
                  type="button"
                  id="mode-toggle-workshop"
                  className={`mode-toggle-btn ${
                    activeBook.mode === 'workshop' ? 'active workshop' : ''
                  }`}
                  aria-pressed={activeBook.mode === 'workshop'}
                  onClick={() => handleToggleBookMode('workshop')}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>Workshop</span>
                </button>
              </div>

              <button
                type="button"
                id="header-export-prompts-btn"
                className="btn btn-secondary workshop-action-btn"
                disabled={(entities || []).length === 0}
                onClick={() => handleExportActiveBookPrompts(true)}
                title={`Download JSON array of { id, type, name, prompt } for ${(entities || []).filter(isEntityMissingImage).length} entities currently missing an image`}
              >
                <Download size={16} aria-hidden="true" />
                <span>Export Missing Prompts (JSON)</span>
              </button>

              <button
                type="button"
                id="header-export-all-prompts-btn"
                className="btn btn-secondary workshop-action-btn"
                disabled={(entities || []).length === 0}
                onClick={() => handleExportActiveBookPrompts(false)}
                title={`Download JSON array for all ${(entities || []).length} entities (regenerate full book from scratch)`}
              >
                <Download size={16} aria-hidden="true" />
                <span>Export All Prompts (JSON)</span>
              </button>

              <button
                type="button"
                id="header-bulk-upload-images-btn"
                className="btn btn-secondary workshop-action-btn"
                disabled={(entities || []).length === 0}
                onClick={handleOpenBulkUploadActiveBook}
                title="Select multiple generated images and auto-match them to characters, locations, items, and settings"
              >
                <Upload size={16} aria-hidden="true" />
                <span>Bulk Upload Images</span>
              </button>

              <button
                type="button"
                id="header-unlock-ai-btn"
                className={`btn workshop-action-btn ${imageGenPassword ? 'btn-locked' : 'btn-secondary'}`}
                onClick={() => setShowUnlockAiModal(true)}
                title={
                  imageGenPassword
                    ? 'AI Image Generation unlocked for this session'
                    : 'Enter password to unlock AI Image Generation'
                }
              >
                {imageGenPassword ? (
                  <Unlock size={16} aria-hidden="true" />
                ) : (
                  <Lock size={16} aria-hidden="true" />
                )}
                <span>{imageGenPassword ? 'AI Gen Unlocked' : 'Unlock AI Gen'}</span>
              </button>

              {activeBook.mode === 'workshop' && (
                <button
                  type="button"
                  id="header-toggle-architect-btn"
                  className="btn btn-primary workshop-action-btn"
                  onClick={() => setWorkshopDrawerOpen((open) => !open)}
                  aria-expanded={workshopDrawerOpen}
                  aria-controls="workshop-architect-drawer"
                >
                  <Sparkles size={17} aria-hidden="true" />
                  <span>{workshopDrawerOpen ? 'Hide AI Architect' : 'AI Architect'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        <main className="main-content">
          {loadingBookDetail ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <Loader2 size={26} className="spin" />
              </div>
              <h3>Opening manuscript…</h3>
              <p>Loading chapters, entities, and Plot Grid from Supabase.</p>
            </div>
          ) : activeView === 'upload' ? (
            <UploadView
              onBookSaved={handleBookSaved}
              onCancel={() => setActiveView(activeBook ? 'chapter' : 'bookshelf')}
              existingSeriesNames={existingSeriesNames}
            />
          ) : activeView === 'chapter' && activeBook ? (
            <ChapterView
              book={activeBook}
              chapters={chapters}
              chapter={selectedChapter}
              entities={entities}
              plotGridCells={plotGridCells}
              onSelectChapter={handleSelectChapter}
              onOpenAddChapter={() => setShowAddChapterModal(true)}
              onRenameChapter={handleRenameChapter}
              onJumpToPlotGrid={() => setActiveView('plot-grid')}
              onScanPlotCell={handleScanPlotGridCell}
              onOpenForkModal={handleOpenForkModal}
              isAnalyzingSequential={isAnalyzingSequential}
              analyzingChapterNumber={analyzingChapterNumber}
              analysisError={analysisError}
              onStartSequentialAnalysis={handleStartSequentialAnalysis}
              onStopSequentialAnalysis={handleStopSequentialAnalysis}
              onReanalyzeAll={handleReanalyzeAll}
              onAnalyzeSingleChapter={handleAnalyzeSingleChapter}
              aiGenUnlocked={Boolean(imageGenPassword)}
              busyImageIds={busyImageIds}
              uploadingImageIds={uploadingImageIds}
              lockingImageIds={lockingImageIds}
              onGenerateImage={handleGenerateImage}
              onUploadImage={handleUploadImage}
              onToggleImageLock={handleToggleImageLock}
              onPromptCopied={(name) =>
                showBriefToast(`Copied image prompt for "${name}" to clipboard.`)
              }
              onGenerateAllForChapter={handleGenerateAllForChapter}
              onCancelBatchImageGeneration={handleCancelBatchImageGeneration}
              batchImageProgress={batchImageProgress}
            />
          ) : activeView === 'characters' && activeBook ? (
            <EntityIndexView
              mode="characters"
              book={activeBook}
              chapters={chapters}
              entities={entities}
              aiGenUnlocked={Boolean(imageGenPassword)}
              busyImageIds={busyImageIds}
              uploadingImageIds={uploadingImageIds}
              lockingImageIds={lockingImageIds}
              onGenerateImage={handleGenerateImage}
              onUploadImage={handleUploadImage}
              onToggleImageLock={handleToggleImageLock}
              onPromptCopied={(name) =>
                showBriefToast(`Copied image prompt for "${name}" to clipboard.`)
              }
              onExportImagePrompts={handleExportActiveBookPrompts}
              onBulkUploadImages={handleOpenBulkUploadActiveBook}
              onJumpToChapterNumber={handleJumpToChapterNumber}
            />
          ) : activeView === 'world' && activeBook ? (
            <EntityIndexView
              mode="world"
              book={activeBook}
              chapters={chapters}
              entities={entities}
              aiGenUnlocked={Boolean(imageGenPassword)}
              busyImageIds={busyImageIds}
              uploadingImageIds={uploadingImageIds}
              lockingImageIds={lockingImageIds}
              onGenerateImage={handleGenerateImage}
              onUploadImage={handleUploadImage}
              onToggleImageLock={handleToggleImageLock}
              onPromptCopied={(name) =>
                showBriefToast(`Copied image prompt for "${name}" to clipboard.`)
              }
              onExportImagePrompts={handleExportActiveBookPrompts}
              onBulkUploadImages={handleOpenBulkUploadActiveBook}
              onJumpToChapterNumber={handleJumpToChapterNumber}
            />
          ) : activeView === 'plot-grid' && activeBook ? (
            <PlotGridView
              book={activeBook}
              chapters={chapters}
              plotGridCells={plotGridCells}
              onJumpToChapterId={handleJumpToChapterId}
              onScanPlotCell={handleScanPlotGridCell}
              onAddSubplotColumn={handleAddSubplotColumn}
              onReanalyzeAll={handleReanalyzeAll}
              isAnalyzingSequential={isAnalyzingSequential}
              analyzingChapterNumber={analyzingChapterNumber}
              onStopSequentialAnalysis={handleStopSequentialAnalysis}
            />
          ) : activeView === 'workshop-notes' && activeBook ? (
            <WorkshopNotesView
              book={activeBook}
              chapters={chapters}
              notes={workshopNotes}
              googleDocsConfigured={googleDocsConfigured}
              onOpenGoogleDocsConfig={() => setShowGoogleDocsConfigModal(true)}
              onUpdateNote={handleUpdateWorkshopNote}
              onDeleteNote={handleDeleteWorkshopNote}
              onOpenDrawer={
                activeBook.mode === 'workshop' ? () => setWorkshopDrawerOpen(true) : null
              }
            />
          ) : (
            <BookshelfView
              books={books}
              loading={loadingBooks}
              error={booksError}
              health={health}
              aiGenUnlocked={Boolean(imageGenPassword)}
              exportingPromptsTarget={exportingPromptsTarget}
              loadingBulkUploadBookId={loadingBulkUploadBookId}
              groupBySeries={groupBySeries}
              selectedSeriesKey={selectedSeriesKey}
              onToggleGroupBySeries={(next) => {
                setGroupBySeries(next);
                if (!next) setSelectedSeriesKey(null);
              }}
              onSelectSeries={setSelectedSeriesKey}
              onOpenUnlockModal={() => setShowUnlockAiModal(true)}
              onExportBookPrompts={handleExportBookPrompts}
              onOpenBulkUploadForBook={handleOpenBulkUploadForBook}
              onOpenBook={openBook}
              onStartUpload={() => setActiveView('upload')}
              onRefresh={loadBookshelf}
              onRenameBook={handleRenameBook}
              onOpenBookSettings={(book) => setBookSettingsTarget(book)}
              onDeleteBook={handleDeleteBook}
            />
          )}
        </main>
      </div>

      {isBookWorkspace && activeBook?.mode === 'workshop' && (
        <WorkshopArchitectDrawer
          book={activeBook}
          chapters={chapters}
          entities={entities}
          activeChapterId={selectedChapter?.id || null}
          isOpen={workshopDrawerOpen}
          onToggleOpen={setWorkshopDrawerOpen}
          onGenerate={handleGenerateWorkshop}
          onSaveNote={handleSaveWorkshopNote}
          googleDocsConfigured={googleDocsConfigured}
          onOpenGoogleDocsConfig={() => setShowGoogleDocsConfigModal(true)}
        />
      )}

      <GoogleDocsConfigModal
        isOpen={showGoogleDocsConfigModal}
        onClose={() => setShowGoogleDocsConfigModal(false)}
        onSaved={() => setGoogleDocsConfigured(hasDirectGoogleDocsIntegration())}
      />

      <ImageGenUnlockModal
        isOpen={showUnlockAiModal}
        isUnlocked={Boolean(imageGenPassword)}
        onClose={() => setShowUnlockAiModal(false)}
        onUnlock={handleUnlockAiImageGen}
        onLock={handleLockAiImageGen}
      />

      <BookSettingsModal
        isOpen={Boolean(bookSettingsTarget)}
        book={bookSettingsTarget}
        existingSeriesNames={existingSeriesNames}
        onClose={() => setBookSettingsTarget(null)}
        onSaveBookSettings={handleSaveBookSettings}
      />

      <BulkUploadImagesModal
        isOpen={Boolean(bulkUploadTarget)}
        book={bulkUploadTarget?.book || null}
        entities={bulkUploadTarget?.entities || []}
        onClose={() => setBulkUploadTarget(null)}
        onUploadImage={handleUploadImageBatchItem}
        onBatchEntitiesSaved={replaceEntitiesBatchInState}
        onBatchComplete={handleBulkBatchComplete}
      />

      {clipboardToast && (
        <div className="app-floating-toast" role="status" aria-live="polite">
          <Check size={18} aria-hidden="true" />
          <span style={{ flex: 1 }}>{clipboardToast}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setClipboardToast('')}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {forkModalChapter && activeBook && (
        <ForkWhatIfModal
          book={activeBook}
          chapter={forkModalChapter}
          isOpen={Boolean(forkModalChapter)}
          isSubmitting={forkingBook}
          error={forkError}
          onClose={() => {
            if (!forkingBook) {
              setForkModalChapter(null);
              setForkError('');
            }
          }}
          onConfirm={handleForkBook}
        />
      )}

      {showAddChapterModal && activeBook && (
        <AddChapterModal
          bookTitle={activeBook.title}
          existingChapters={chapters}
          onCancel={() => setShowAddChapterModal(false)}
          onAddChapters={handleAddChapters}
        />
      )}

      {showManageChaptersModal && activeBook && (
        <ManageChaptersModal
          bookTitle={activeBook.title}
          chapters={chapters}
          onCancel={() => setShowManageChaptersModal(false)}
          onRenameChapter={handleRenameChapter}
          onDeleteChapter={handleDeleteChapter}
          onDeletePendingChapters={handleDeletePendingChapters}
        />
      )}
    </div>
  );
}
