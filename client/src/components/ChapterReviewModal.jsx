import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  Loader2,
  Save,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import {
  countWords,
  getChapterDisplayInfo,
  isPrologueTitle,
  mergeChapters,
  renumberChapters,
  splitChapterAtIndex,
} from '../utils/chapterSplitter.js';
import { PdfDetectionModeControl } from './PdfDetectionModeControl.jsx';

import { parseSeriesOrderInput } from '../utils/bookSeries.js';

export function ChapterReviewModal({
  initialTitle,
  initialAuthor,
  initialSeriesName = '',
  initialSeriesOrder = '',
  existingSeriesNames = [],
  initialChapters,
  chapterDetectionMode = 'standard',
  onChangeDetectionMode,
  reparsingMode = false,
  saving,
  error,
  onCancel,
  onConfirmSave,
}) {
  const [title, setTitle] = useState(initialTitle || 'Untitled Manuscript');
  const [author, setAuthor] = useState(initialAuthor || '');
  const [seriesName, setSeriesName] = useState(initialSeriesName || '');
  const [seriesOrderDraft, setSeriesOrderDraft] = useState(
    initialSeriesOrder !== null && initialSeriesOrder !== undefined && initialSeriesOrder !== ''
      ? String(initialSeriesOrder)
      : ''
  );
  const [chapters, setChapters] = useState(() => renumberChapters(initialChapters || []));
  const [expandedId, setExpandedId] = useState(chapters[0]?.id || null);
  const [splitHint, setSplitHint] = useState('');
  const textareaRefs = useRef({});

  useEffect(() => {
    const next = renumberChapters(initialChapters || []);
    setChapters(next);
    setExpandedId(next[0]?.id || null);
  }, [initialChapters]);

  const totalWords = chapters.reduce((acc, ch) => acc + countWords(ch.raw_text), 0);

  const handleRename = (index, nextTitle) => {
    setChapters((prev) =>
      prev.map((ch, i) => (i === index ? { ...ch, title: nextTitle } : ch))
    );
  };

  const handleTextChange = (index, nextText) => {
    setChapters((prev) =>
      prev.map((ch, i) => (i === index ? { ...ch, raw_text: nextText } : ch))
    );
  };

  const handleDelete = (index) => {
    if (chapters.length <= 1) return;
    setChapters((prev) => renumberChapters(prev.filter((_, i) => i !== index)));
  };

  const handleMerge = (firstIndex, secondIndex) => {
    setChapters((prev) => mergeChapters(prev, firstIndex, secondIndex));
    setSplitHint('');
  };

  const handleMove = (index, delta) => {
    setChapters((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return renumberChapters(copy);
    });
  };

  const handleSplitAtCursor = (index, chapterId) => {
    const textarea = textareaRefs.current[chapterId];
    if (!textarea) return;
    const cursorPos = textarea.selectionStart;
    if (!cursorPos || cursorPos <= 0 || cursorPos >= textarea.value.length) {
      setSplitHint('Place your cursor inside the chapter text where you want the new chapter to start.');
      return;
    }
    setSplitHint('');
    setChapters((prev) => splitChapterAtIndex(prev, index, cursorPos));
  };

  const handleSave = () => {
    if (!title.trim() || chapters.length === 0) return;
    const parsedOrder = parseSeriesOrderInput(seriesOrderDraft);
    if (Number.isNaN(parsedOrder)) {
      setSplitHint('Book # in Series must be a valid non-negative number (e.g., 1, 1.5, or 2).');
      return;
    }
    const cleanSeriesName = seriesName.trim();
    onConfirmSave({
      title: title.trim(),
      author: author.trim(),
      series_name: cleanSeriesName || null,
      series_order: cleanSeriesName ? parsedOrder : null,
      chapters: chapters.map((ch, idx) => ({
        chapter_number: idx + 1,
        title: ch.title.trim() || `Chapter ${idx + 1}`,
        raw_text: ch.raw_text.trim(),
      })),
    });
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="review-modal-title">
      <div className="modal-dialog">
        <div className="modal-header">
          <div>
            <h2 id="review-modal-title">Review Detected Chapters</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--ink-muted)', marginTop: 2 }}>
              Rename, merge, split at cursor, or trim front-matter before saving to Supabase.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={saving}
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="banner banner-error">{error}</div>}
          {splitHint && <div className="banner banner-warning">{splitHint}</div>}

          {onChangeDetectionMode && (
            <PdfDetectionModeControl
              compact
              value={chapterDetectionMode}
              onChange={onChangeDetectionMode}
              disabled={saving || reparsingMode}
              label={
                reparsingMode
                  ? 'Re-scanning PDF page formatting…'
                  : 'Switch PDF Chapter Detection Format'
              }
            />
          )}

          <div className="form-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="review-book-title">
                Book Title
              </label>
              <input
                id="review-book-title"
                className="text-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter story or novel title"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="review-book-author">
                Author (optional)
              </label>
              <input
                id="review-book-author"
                className="text-input"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Author name"
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="review-book-series-name">
                Series Name (optional)
              </label>
              <input
                id="review-book-series-name"
                className="text-input"
                type="text"
                list="review-series-suggestions"
                value={seriesName}
                onChange={(e) => setSeriesName(e.target.value)}
                placeholder="Leave blank for standalone card"
              />
              <datalist id="review-series-suggestions">
                {existingSeriesNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="review-book-series-order">
                Book # in Series (optional)
              </label>
              <input
                id="review-book-series-order"
                className="text-input"
                type="number"
                step="any"
                min="0"
                value={seriesOrderDraft}
                onChange={(e) => setSeriesOrderDraft(e.target.value)}
                placeholder="e.g., 1, 2, or 1.5"
              />
            </div>
          </div>

          <div className="review-chapter-list">
            {chapters.map((chapter, index) => {
              const isExpanded = expandedId === chapter.id;
              const words = countWords(chapter.raw_text);
              const displayInfo = getChapterDisplayInfo(chapter, chapters);
              const isPrologue = isPrologueTitle(chapter.title);
              return (
                <div key={chapter.id} className="review-chapter-item">
                  <div className="review-chapter-row">
                    <span className="review-chapter-num">{displayInfo.badgeLabel}</span>
                    <input
                      type="text"
                      className="review-chapter-title-input"
                      aria-label={`${displayInfo.badgeLabel} title`}
                      value={chapter.title}
                      onChange={(e) => handleRename(index, e.target.value)}
                    />
                    <span className="review-chapter-words">{words.toLocaleString()} words</span>

                    <div className="review-chapter-actions">
                      {index === 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            handleRename(index, isPrologue ? 'Chapter 1' : 'Prologue')
                          }
                          title={
                            isPrologue
                              ? 'Switch back to Chapter 1'
                              : 'Mark first section as Prologue'
                          }
                        >
                          {isPrologue ? 'Mark Ch. 1' : 'Mark Prologue'}
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setExpandedId(isExpanded ? null : chapter.id)}
                        title="Inspect or split chapter text"
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        {isExpanded ? 'Hide Text' : 'Edit / Split'}
                      </button>

                      {index > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleMerge(index - 1, index)}
                          title="Merge with previous chapter"
                        >
                          <ArrowUpToLine size={14} />
                          Merge Up
                        </button>
                      )}

                      {index < chapters.length - 1 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleMerge(index, index + 1)}
                          title="Merge with next chapter"
                        >
                          <ArrowDownToLine size={14} />
                          Merge Down
                        </button>
                      )}

                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleMove(index, -1)}
                        disabled={index === 0}
                        title="Move chapter up"
                        aria-label={`Move ${displayInfo.badgeLabel} up`}
                      >
                        <ArrowUp size={15} />
                      </button>

                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleMove(index, 1)}
                        disabled={index === chapters.length - 1}
                        title="Move chapter down"
                        aria-label={`Move ${displayInfo.badgeLabel} down`}
                      >
                        <ArrowDown size={15} />
                      </button>

                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleDelete(index)}
                        disabled={chapters.length <= 1}
                        title="Remove chapter"
                        aria-label={`Remove chapter ${chapter.chapter_number}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="review-chapter-editor">
                      <div className="review-split-bar">
                        <span>
                          Click inside the manuscript text below to set a split point, then click{' '}
                          <strong>Split at Cursor</strong>.
                        </span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleSplitAtCursor(index, chapter.id)}
                        >
                          <Scissors size={14} />
                          Split at Cursor
                        </button>
                      </div>
                      <textarea
                        ref={(el) => {
                          textareaRefs.current[chapter.id] = el;
                        }}
                        className="textarea-input"
                        style={{ minHeight: 200 }}
                        value={chapter.raw_text}
                        onChange={(e) => handleTextChange(index, e.target.value)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <div style={{ fontSize: '0.85rem', color: 'var(--ink-secondary)' }}>
            <strong>{chapters.length}</strong> chapter{chapters.length === 1 ? '' : 's'} &middot;{' '}
            <strong>{totalWords.toLocaleString()}</strong> total words
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              id="confirm-save-book-btn"
              className="btn btn-primary"
              onClick={handleSave}
              disabled={saving || !title.trim() || chapters.length === 0}
            >
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? 'Saving Book…' : 'Save Book to Library'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
