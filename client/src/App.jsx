import { useCallback, useEffect, useRef, useState } from 'react';
import { BookMarked, Loader2, Menu } from 'lucide-react';
import { api } from './utils/api.js';
import { Sidebar } from './components/Sidebar.jsx';
import { AddChapterModal } from './components/AddChapterModal.jsx';
import { ManageChaptersModal } from './components/ManageChaptersModal.jsx';
import { BookshelfView } from './views/BookshelfView.jsx';
import { UploadView } from './views/UploadView.jsx';
import { ChapterView } from './views/ChapterView.jsx';
import { EntityIndexView } from './views/EntityIndexView.jsx';
import { PlotGridView } from './views/PlotGridView.jsx';

export default function App() {
  const [health, setHealth] = useState(null);
  const [books, setBooks] = useState([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [booksError, setBooksError] = useState('');

  // Navigation & responsive sidebar
  const [activeView, setActiveView] = useState('bookshelf'); // bookshelf | upload | chapter | characters | world | plot-grid
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAddChapterModal, setShowAddChapterModal] = useState(false);
  const [showManageChaptersModal, setShowManageChaptersModal] = useState(false);

  // Active book state
  const [activeBook, setActiveBook] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [entities, setEntities] = useState([]);
  const [plotGridCells, setPlotGridCells] = useState([]);
  const [selectedChapterId, setSelectedChapterId] = useState(null);
  const [loadingBookDetail, setLoadingBookDetail] = useState(false);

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

  const loadBookshelf = useCallback(async () => {
    setLoadingBooks(true);
    setBooksError('');
    try {
      const [healthRes, booksRes] = await Promise.all([
        api.getHealth().catch(() => null),
        api.listBooks().catch((err) => ({ __error: err.message })),
      ]);
      if (healthRes) setHealth(healthRes);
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
    setLoadingBookDetail(true);
    try {
      const data = await api.getBook(bookId);
      setActiveBook(data.book);
      setChapters(data.chapters || []);
      setEntities(data.entities || []);
      setPlotGridCells(data.plotGridCells || []);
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

  const replaceEntityInState = useCallback((updatedEntity) => {
    if (!updatedEntity?.id) return;
    setEntities((prev) => prev.map((e) => (e.id === updatedEntity.id ? updatedEntity : e)));
  }, []);

  const handleGenerateImage = useCallback(
    async (entityId, visualPrompt) => {
      setBusyImageIds((prev) => new Set(prev).add(entityId));
      try {
        const res = await api.generateImage({ entityId, visualPrompt });
        replaceEntityInState(res.entity);
        return res.entity;
      } finally {
        setBusyImageIds((prev) => {
          const next = new Set(prev);
          next.delete(entityId);
          return next;
        });
      }
    },
    [replaceEntityInState]
  );

  const handleUploadImage = useCallback(
    async (entityId, file) => {
      setUploadingImageIds((prev) => new Set(prev).add(entityId));
      try {
        const res = await api.uploadImage({ entityId, file });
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

  const handleGenerateAllForChapter = useCallback(
    async (chapterEntities) => {
      const unlocked = chapterEntities.filter((e) => !e.metadata_json?.imageLocked);
      const missing = unlocked.filter((e) => !e.image_url);
      const targets = missing.length > 0 ? missing : unlocked;
      if (targets.length === 0) return;

      setBatchImageProgress({ completed: 0, total: targets.length });
      let completed = 0;

      for (const ent of targets) {
        try {
          await handleGenerateImage(ent.id, ent.visual_prompt);
        } catch {
          // Continue generating remaining chapter cards even if one fails
        }
        completed += 1;
        setBatchImageProgress({ completed, total: targets.length });
      }

      setBatchImageProgress(null);
    },
    [handleGenerateImage]
  );

  const scrollToPageTop = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    document.querySelector('.main-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectView = useCallback(
    (view) => {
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

  const selectedChapter =
    chapters.find((c) => c.id === selectedChapterId) || chapters[0] || null;

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        activeBook={activeBook}
        onRenameBook={handleRenameBook}
        chapters={chapters}
        entities={entities}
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
              {activeBook && activeView !== 'bookshelf' && activeView !== 'upload'
                ? activeBook.title
                : 'Story Architect'}
            </span>
          </div>

          <div style={{ width: 34 }} />
        </header>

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
              isAnalyzingSequential={isAnalyzingSequential}
              analyzingChapterNumber={analyzingChapterNumber}
              analysisError={analysisError}
              onStartSequentialAnalysis={handleStartSequentialAnalysis}
              onStopSequentialAnalysis={handleStopSequentialAnalysis}
              onReanalyzeAll={handleReanalyzeAll}
              onAnalyzeSingleChapter={handleAnalyzeSingleChapter}
              busyImageIds={busyImageIds}
              uploadingImageIds={uploadingImageIds}
              lockingImageIds={lockingImageIds}
              onGenerateImage={handleGenerateImage}
              onUploadImage={handleUploadImage}
              onToggleImageLock={handleToggleImageLock}
              onGenerateAllForChapter={handleGenerateAllForChapter}
              batchImageProgress={batchImageProgress}
            />
          ) : activeView === 'characters' && activeBook ? (
            <EntityIndexView
              mode="characters"
              book={activeBook}
              chapters={chapters}
              entities={entities}
              busyImageIds={busyImageIds}
              uploadingImageIds={uploadingImageIds}
              lockingImageIds={lockingImageIds}
              onGenerateImage={handleGenerateImage}
              onUploadImage={handleUploadImage}
              onToggleImageLock={handleToggleImageLock}
              onJumpToChapterNumber={handleJumpToChapterNumber}
            />
          ) : activeView === 'world' && activeBook ? (
            <EntityIndexView
              mode="world"
              book={activeBook}
              chapters={chapters}
              entities={entities}
              busyImageIds={busyImageIds}
              uploadingImageIds={uploadingImageIds}
              lockingImageIds={lockingImageIds}
              onGenerateImage={handleGenerateImage}
              onUploadImage={handleUploadImage}
              onToggleImageLock={handleToggleImageLock}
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
          ) : (
            <BookshelfView
              books={books}
              loading={loadingBooks}
              error={booksError}
              health={health}
              onOpenBook={openBook}
              onStartUpload={() => setActiveView('upload')}
              onRefresh={loadBookshelf}
              onRenameBook={handleRenameBook}
              onDeleteBook={handleDeleteBook}
            />
          )}
        </main>
      </div>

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
