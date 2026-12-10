import { useEffect, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Check,
  Compass,
  Grid3X3,
  Library,
  Loader2,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { getChapterDisplayInfo } from '../utils/chapterSplitter.js';
import { isDungeonCrawlerCarlBook } from '../utils/bookFeatures.js';

export function Sidebar({
  activeView,
  onSelectView,
  activeBook,
  onRenameBook,
  chapters,
  entities,
  workshopNotesCount = 0,
  selectedChapterId,
  onSelectChapter,
  onOpenAddChapter,
  onOpenManageChapters,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  const [editingBookTitle, setEditingBookTitle] = useState(false);
  const [bookTitleDraft, setBookTitleDraft] = useState('');
  const [savingBookTitle, setSavingBookTitle] = useState(false);
  const [renameError, setRenameError] = useState('');

  useEffect(() => {
    setEditingBookTitle(false);
    setBookTitleDraft(activeBook?.title || '');
    setRenameError('');
  }, [activeBook?.id, activeBook?.title]);

  const handleSaveBookTitle = async (e) => {
    e?.preventDefault?.();
    if (!activeBook?.id || !onRenameBook || savingBookTitle) return;
    const clean = bookTitleDraft.trim();
    if (!clean) {
      setRenameError('Title cannot be empty.');
      return;
    }
    if (clean === activeBook.title) {
      setEditingBookTitle(false);
      setRenameError('');
      return;
    }
    setSavingBookTitle(true);
    setRenameError('');
    try {
      await onRenameBook(activeBook.id, clean);
      setEditingBookTitle(false);
    } catch (err) {
      setRenameError(err.message || 'Could not rename book.');
    } finally {
      setSavingBookTitle(false);
    }
  };

  const isDccBook = isDungeonCrawlerCarlBook(activeBook);
  const characterCount = entities.filter((e) => e.entity_type === 'character').length;
  const worldCount = entities.filter(
    (e) =>
      e.entity_type === 'location' ||
      e.entity_type === 'item' ||
      (isDccBook && e.entity_type === 'achievement')
  ).length;

  const handleNav = (view) => {
    onSelectView(view);
    onCloseMobile();
  };

  const handleChapterPick = (chapterId) => {
    onSelectChapter(chapterId);
    onSelectView('chapter');
    onCloseMobile();
  };

  return (
    <>
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'visible' : ''}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-header">
          <button
            type="button"
            className="brand-button"
            onClick={() => handleNav('bookshelf')}
            title="Story Architect — Bookshelf"
          >
            <span className="brand-mark">
              <BookMarked size={18} />
            </span>
            {!collapsed && (
              <span className="brand-text">
                <span className="brand-title">Story Architect</span>
                <span className="brand-subtitle">Literary Studio</span>
              </span>
            )}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={mobileOpen ? onCloseMobile : onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {mobileOpen ? (
              <X size={18} />
            ) : collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
        </div>

        <div className="sidebar-scroll">
          <div>
            {!collapsed && <div className="sidebar-section-label">Library</div>}
            <nav className="sidebar-nav">
              <button
                type="button"
                id="nav-bookshelf"
                className={`nav-item ${activeView === 'bookshelf' ? 'active' : ''}`}
                onClick={() => handleNav('bookshelf')}
                title="Bookshelf"
              >
                <Library size={18} />
                {!collapsed && <span className="nav-item-label">Bookshelf</span>}
              </button>
              <button
                type="button"
                id="nav-upload"
                className={`nav-item ${activeView === 'upload' ? 'active' : ''}`}
                onClick={() => handleNav('upload')}
                title="Import Story"
              >
                <Plus size={18} />
                {!collapsed && <span className="nav-item-label">Import Story</span>}
              </button>
            </nav>
          </div>

          {activeBook && (
            <>
              {!collapsed && (
                <div className="sidebar-active-book">
                  {editingBookTitle ? (
                    <form onSubmit={handleSaveBookTitle} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input
                          type="text"
                          className="text-input"
                          style={{ padding: '5px 8px', fontSize: '0.88rem' }}
                          value={bookTitleDraft}
                          onChange={(e) => setBookTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setEditingBookTitle(false);
                              setBookTitleDraft(activeBook.title || '');
                              setRenameError('');
                            }
                          }}
                          autoFocus
                          disabled={savingBookTitle}
                          aria-label="Edit active book title"
                        />
                        <button
                          type="submit"
                          className="icon-btn"
                          disabled={savingBookTitle || !bookTitleDraft.trim()}
                          title="Save title"
                          aria-label="Save book title"
                        >
                          {savingBookTitle ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={savingBookTitle}
                          onClick={() => {
                            setEditingBookTitle(false);
                            setBookTitleDraft(activeBook.title || '');
                            setRenameError('');
                          }}
                          title="Cancel"
                          aria-label="Cancel renaming book"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      {renameError && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--accent-danger)' }}>
                          {renameError}
                        </div>
                      )}
                    </form>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <div className="sidebar-active-book-title">{activeBook.title}</div>
                      {onRenameBook && (
                        <button
                          type="button"
                          id="sidebar-rename-book-btn"
                          className="icon-btn"
                          style={{ padding: 3, flexShrink: 0 }}
                          onClick={() => {
                            setBookTitleDraft(activeBook.title || '');
                            setRenameError('');
                            setEditingBookTitle(true);
                          }}
                          title="Rename book"
                          aria-label="Rename book"
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                    </div>
                  )}
                  {activeBook.author && (
                    <div className="sidebar-active-book-author">{activeBook.author}</div>
                  )}
                  {!collapsed && (
                    <div
                      className={`sidebar-mode-pill ${
                        activeBook.mode === 'workshop' ? 'workshop' : 'archive'
                      }`}
                    >
                      {activeBook.mode === 'workshop' ? 'Workshop Mode' : 'Archive Mode'}
                      {activeBook.fork_chapter_number
                        ? ` · What-If Ch. ${activeBook.fork_chapter_number}`
                        : ''}
                    </div>
                  )}
                </div>
              )}

              <div>
                {!collapsed && <div className="sidebar-section-label">Story Workspace</div>}
                <nav className="sidebar-nav">
                  <button
                    type="button"
                    id="nav-chapters"
                    className={`nav-item ${activeView === 'chapter' ? 'active' : ''}`}
                    onClick={() => handleNav('chapter')}
                    title="Chapters"
                  >
                    <BookOpen size={18} />
                    {!collapsed && (
                      <>
                        <span className="nav-item-label">Chapters</span>
                        <span className="nav-count">{chapters.length}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    id="nav-characters"
                    className={`nav-item ${activeView === 'characters' ? 'active' : ''}`}
                    onClick={() => handleNav('characters')}
                    title="Character Index"
                  >
                    <Users size={18} />
                    {!collapsed && (
                      <>
                        <span className="nav-item-label">Character Index</span>
                        <span className="nav-count">{characterCount}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    id="nav-world"
                    className={`nav-item ${activeView === 'world' ? 'active' : ''}`}
                    onClick={() => handleNav('world')}
                    title="Locations & Items Index"
                  >
                    <Compass size={18} />
                    {!collapsed && (
                      <>
                        <span className="nav-item-label">Locations &amp; Items</span>
                        <span className="nav-count">{worldCount}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    id="nav-plot-grid"
                    className={`nav-item ${activeView === 'plot-grid' ? 'active' : ''}`}
                    onClick={() => handleNav('plot-grid')}
                    title="Plot Grid"
                  >
                    <Grid3X3 size={18} />
                    {!collapsed && <span className="nav-item-label">Plot Grid</span>}
                  </button>
                  <button
                    type="button"
                    id="nav-workshop-notes"
                    className={`nav-item ${activeView === 'workshop-notes' ? 'active' : ''}`}
                    onClick={() => handleNav('workshop-notes')}
                    title="Workshop Notes"
                  >
                    <NotebookPen size={18} />
                    {!collapsed && (
                      <>
                        <span className="nav-item-label">Workshop Notes</span>
                        {workshopNotesCount > 0 && (
                          <span className="nav-badge">{workshopNotesCount}</span>
                        )}
                      </>
                    )}
                  </button>
                </nav>
              </div>

              {!collapsed && (
                <div>
                  <div
                    className="sidebar-section-label"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingRight: 4,
                    }}
                  >
                    <span>Chapter Index</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {chapters.length > 0 && onOpenManageChapters && (
                        <button
                          type="button"
                          id="sidebar-manage-chapters-btn"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '2px 6px', fontSize: '0.72rem' }}
                          onClick={() => {
                            onOpenManageChapters();
                            onCloseMobile();
                          }}
                          title="Rename or remove chapters"
                        >
                          <SlidersHorizontal size={12} />
                          Manage
                        </button>
                      )}
                      <button
                        type="button"
                        id="sidebar-add-chapter-btn"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                        onClick={() => {
                          onOpenAddChapter();
                          onCloseMobile();
                        }}
                        title="Add next chapter to this book"
                      >
                        <Plus size={12} />
                        Add
                      </button>
                    </div>
                  </div>
                  <div className="chapter-list-nav">
                    {chapters.map((chapter) => {
                      const info = getChapterDisplayInfo(chapter, chapters);
                      return (
                        <button
                          key={chapter.id}
                          type="button"
                          className={`chapter-nav-item ${
                            activeView === 'chapter' && selectedChapterId === chapter.id
                              ? 'active'
                              : ''
                          }`}
                          onClick={() => handleChapterPick(chapter.id)}
                          title={chapter.title}
                        >
                          <span className={`status-dot ${chapter.status || 'pending'}`} />
                          <span className="chapter-num-mono">{info.shortCode}</span>
                          <span className="nav-item-label">{chapter.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
