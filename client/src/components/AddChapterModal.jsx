import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  Loader2,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  X,
} from 'lucide-react';
import {
  ACCEPTED_FILE_EXTENSIONS,
  parseMultipleUploadedFiles,
} from '../utils/parsers/index.js';
import {
  countWords,
  getChapterDisplayInfo,
  getNextLogicalChapterNumber,
  getNextLogicalChapterTitle,
  isPrologueTitle,
  isSpecialSectionTitle,
  mergeChapters,
  rebalanceGenericChapterTitles,
  renumberChapters,
  renumberChapterTitlesFrom,
  splitChapterAtIndex,
  splitTextIntoChapters,
} from '../utils/chapterSplitter.js';
import { PdfDetectionModeControl } from './PdfDetectionModeControl.jsx';

export function AddChapterModal({
  bookTitle,
  existingChapters = [],
  onCancel,
  onAddChapters,
}) {
  const endChapterNumber = getNextLogicalChapterNumber(existingChapters);
  const endSuggestedTitle = getNextLogicalChapterTitle(existingChapters);
  const firstExistingNumbered = existingChapters.find((c) => !isSpecialSectionTitle(c.title));
  const existingStartsAtChapterOne = Boolean(
    firstExistingNumbered &&
      /^chapter\s+0*1(?:\b|$)/i.test(String(firstExistingNumbered.title || '').trim())
  );

  const [insertPosition, setInsertPosition] = useState('end'); // 'end' | 'front'
  const [shiftExistingTitles, setShiftExistingTitles] = useState(existingStartsAtChapterOne);
  const nextChapterNumber = insertPosition === 'front' ? 1 : endChapterNumber;
  const suggestedTitle = insertPosition === 'front' ? 'Chapter 1' : endSuggestedTitle;

  const [mode, setMode] = useState('paste'); // 'paste' | 'file'
  const [chapterDetectionMode, setChapterDetectionMode] = useState('standard');
  const [lastFiles, setLastFiles] = useState([]);
  const [title, setTitle] = useState(suggestedTitle);
  const [rawText, setRawText] = useState('');
  const [parsedList, setParsedList] = useState(null); // array when reviewing detected chapters
  const [reviewSource, setReviewSource] = useState('file'); // 'file' | 'paste'
  const [expandedId, setExpandedId] = useState(null);
  const [splitHint, setSplitHint] = useState('');
  const [parsingStatus, setParsingStatus] = useState('');
  const [error, setError] = useState('');
  const [savingMode, setSavingMode] = useState(''); // '' | 'save' | 'analyze'
  const fileInputRef = useRef(null);
  const textareaRefs = useRef({});

  const handleChangeInsertPosition = (nextPos) => {
    if (nextPos === insertPosition) return;
    const prevSuggested = insertPosition === 'front' ? 'Chapter 1' : endSuggestedTitle;
    const nextSuggested = nextPos === 'front' ? 'Chapter 1' : endSuggestedTitle;
    const prevBase = insertPosition === 'front' ? 1 : endChapterNumber;
    const nextBase = nextPos === 'front' ? 1 : endChapterNumber;

    setInsertPosition(nextPos);
    if (!title.trim() || title.trim() === prevSuggested) {
      setTitle(nextSuggested);
    }
    if (parsedList) {
      setParsedList((prev) => {
        if (!prev) return prev;
        const allBareSequentialFromPrev = prev.every((ch, idx) => {
          const m = String(ch?.title || '').trim().match(/^chapter\s+0*(\d+)$/i);
          return Boolean(m) && Number.parseInt(m[1], 10) === prevBase + idx;
        });
        if (!allBareSequentialFromPrev) return prev;
        return prev.map((ch, idx) => ({
          ...ch,
          title: `Chapter ${nextBase + idx}`,
        }));
      });
    }
  };

  const handleFilesSelected = async (fileList, overrideMode = null) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;
    const activeMode = overrideMode || chapterDetectionMode;
    setLastFiles(files);
    setError('');
    setSplitHint('');
    setParsingStatus(
      files.length === 1 ? `Reading "${files[0].name}"…` : `Reading ${files.length} files…`
    );
    try {
      const parsed = await parseMultipleUploadedFiles(
        files,
        (msg) => setParsingStatus(msg),
        {
          chapterDetectionMode: activeMode,
          startChapterNumber: nextChapterNumber,
        }
      );
      const list = renumberChapters(
        rebalanceGenericChapterTitles(
          (parsed.chapters || []).map((ch, idx) => ({
            id: ch.id,
            title:
              parsed.chapters.length === 1 &&
              (ch.title === 'Chapter 1' || ch.title === suggestedTitle)
                ? suggestedTitle
                : ch.title || `Chapter ${nextChapterNumber + idx}`,
            raw_text: ch.raw_text,
          })),
          nextChapterNumber
        )
      );
      setReviewSource('file');
      setParsedList(list);
      setExpandedId(null);
    } catch (err) {
      setError(err.message || 'Could not parse file(s).');
    } finally {
      setParsingStatus('');
    }
  };

  const handleDetectPastedChapters = () => {
    setError('');
    setSplitHint('');
    if (!rawText.trim()) {
      setError('Please paste chapter text first.');
      return;
    }
    const detected = splitTextIntoChapters(rawText, {
      startChapterNumber: nextChapterNumber,
    });
    if (detected.length === 0) {
      setError('Could not detect any readable text.');
      return;
    }
    const list = renumberChapters(
      rebalanceGenericChapterTitles(
        detected.map((ch, idx) => {
          if (
            detected.length === 1 &&
            (ch.title === 'Chapter 1' || ch.title === suggestedTitle) &&
            title.trim()
          ) {
            return { ...ch, title: title.trim() };
          }
          return {
            ...ch,
            title: ch.title || `Chapter ${nextChapterNumber + idx}`,
          };
        }),
        nextChapterNumber
      )
    );
    setReviewSource('paste');
    setParsedList(list);
    setExpandedId(null);
  };

  const moveParsedChapter = (index, delta) => {
    setParsedList((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return renumberChapters(copy);
    });
  };

  const handleMergeParsed = (firstIndex, secondIndex) => {
    setSplitHint('');
    setParsedList((prev) => (prev ? mergeChapters(prev, firstIndex, secondIndex) : prev));
  };

  const handleSplitParsedAtCursor = (index, chapterId) => {
    const textarea = textareaRefs.current[chapterId];
    if (!textarea) return;
    const cursorPos = textarea.selectionStart;
    if (!cursorPos || cursorPos <= 0 || cursorPos >= textarea.value.length) {
      setSplitHint('Place your cursor inside the chapter text where you want the new chapter to start.');
      return;
    }
    setSplitHint('');
    setParsedList((prev) => (prev ? splitChapterAtIndex(prev, index, cursorPos) : prev));
  };

  const buildChaptersPayload = () => {
    const activeReviewList =
      parsedList && ((mode === 'file' && reviewSource === 'file') || (mode === 'paste' && reviewSource === 'paste'))
        ? parsedList
        : null;

    if (activeReviewList) {
      if (activeReviewList.length === 0) {
        throw new Error('At least one non-empty chapter is required.');
      }
      return activeReviewList
        .map((c, idx) => ({
          title: c.title.trim() || `Chapter ${nextChapterNumber + idx}`,
          raw_text: c.raw_text.trim(),
        }))
        .filter((c) => c.raw_text.length > 0);
    }

    if (mode === 'file') {
      throw new Error('Please upload one or more files first.');
    }

    if (!rawText.trim()) {
      throw new Error('Please paste the chapter text.');
    }

    const detected = rebalanceGenericChapterTitles(
      splitTextIntoChapters(rawText, { startChapterNumber: nextChapterNumber }),
      nextChapterNumber
    );
    // If user pasted multiple chapters at once, preserve all detected chapters
    if (detected.length > 1) {
      return detected.map((ch) => ({
        title: ch.title,
        raw_text: ch.raw_text,
      }));
    }

    // Single pasted chapter: respect user's title input (or detected Prologue/Chapter heading if user left default)
    const detectedTitle = detected[0]?.title;
    const useDetectedHeading =
      detectedTitle &&
      detectedTitle !== 'Chapter 1' &&
      detectedTitle !== suggestedTitle &&
      title.trim() === suggestedTitle;

    return [
      {
        title: useDetectedHeading ? detectedTitle : title.trim() || suggestedTitle,
        raw_text: detected[0]?.raw_text || rawText.trim(),
      },
    ];
  };

  const handleSubmit = async (analyzeAfter) => {
    setError('');
    let payload;
    try {
      payload = buildChaptersPayload();
    } catch (err) {
      setError(err.message);
      return;
    }

    const numberedPayloadCount = payload.filter((ch) => !isSpecialSectionTitle(ch.title)).length;
    setSavingMode(analyzeAfter ? 'analyze' : 'save');
    try {
      await onAddChapters(payload, {
        analyzeAfter,
        position: insertPosition,
        shiftChapterTitles:
          insertPosition === 'front' && shiftExistingTitles && numberedPayloadCount > 0,
      });
    } catch (err) {
      setError(err.message || 'Failed to add chapter(s).');
      setSavingMode('');
    }
  };

  const busy = Boolean(savingMode) || Boolean(parsingStatus);
  const showingReviewList =
    Boolean(parsedList) &&
    ((mode === 'file' && reviewSource === 'file') || (mode === 'paste' && reviewSource === 'paste'));

  const previewNewChapters = showingReviewList
    ? parsedList.map((ch, idx) => ({
        ...ch,
        chapter_number: insertPosition === 'front' ? idx + 1 : existingChapters.length + idx + 1,
      }))
    : [];
  const previewAllChapters =
    insertPosition === 'front'
      ? [
          ...previewNewChapters,
          ...existingChapters.map((ch, idx) => ({
            ...ch,
            chapter_number: (Number(ch.chapter_number) || idx + 1) + previewNewChapters.length,
          })),
        ]
      : [...existingChapters, ...previewNewChapters];
  const reviewTotalWords = showingReviewList
    ? parsedList.reduce((acc, ch) => acc + countWords(ch.raw_text), 0)
    : 0;

  const renderReviewList = () => (
    <div className="review-chapter-list">
      {splitHint && <div className="banner banner-warning" style={{ marginBottom: 0 }}>{splitHint}</div>}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 4,
        }}
      >
        <span style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
          Detected <strong>{parsedList.length}</strong> section
          {parsedList.length === 1 ? '' : 's'} &middot;{' '}
          <strong>{reviewTotalWords.toLocaleString()}</strong> total words
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {parsedList.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() =>
                setParsedList((prev) =>
                  prev ? renumberChapterTitlesFrom(prev, nextChapterNumber) : prev
                )
              }
              title={`Renumber section titles sequentially starting from Chapter ${nextChapterNumber}`}
            >
              Renumber from Ch. {nextChapterNumber}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => {
              setParsedList(null);
              setExpandedId(null);
              setSplitHint('');
              if (reviewSource === 'file') setLastFiles([]);
            }}
          >
            {reviewSource === 'file' ? 'Choose Different Files' : 'Back to Paste Text'}
          </button>
        </div>
      </div>

      {parsedList.map((ch, idx) => {
        const previewCh = previewNewChapters[idx];
        const displayInfo = getChapterDisplayInfo(previewCh, previewAllChapters);
        const isExpanded = expandedId === ch.id;
        const isPrologue = isPrologueTitle(ch.title);
        return (
          <div key={ch.id} className="review-chapter-item">
            <div className="review-chapter-row">
              <span className="review-chapter-num">{displayInfo.badgeLabel}</span>
              <input
                type="text"
                className="review-chapter-title-input"
                aria-label={`${displayInfo.badgeLabel} title`}
                value={ch.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setParsedList((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, title: val } : item))
                  );
                }}
              />
              <span className="review-chapter-words">
                {countWords(ch.raw_text).toLocaleString()} words
              </span>

              <div className="review-chapter-actions">
                {(existingChapters.length === 0 || insertPosition === 'front') && idx === 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const nextTitle = isPrologue ? 'Chapter 1' : 'Prologue';
                      setParsedList((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, title: nextTitle } : item))
                      );
                    }}
                  >
                    {isPrologue ? 'Mark Ch. 1' : 'Mark Prologue'}
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setExpandedId(isExpanded ? null : ch.id)}
                  title="Inspect or split chapter text"
                >
                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {isExpanded ? 'Hide Text' : 'Edit / Split'}
                </button>

                {idx > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleMergeParsed(idx - 1, idx)}
                    title="Merge with previous chapter"
                  >
                    <ArrowUpToLine size={14} />
                    Merge Up
                  </button>
                )}

                {idx < parsedList.length - 1 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleMergeParsed(idx, idx + 1)}
                    title="Merge with next chapter"
                  >
                    <ArrowDownToLine size={14} />
                    Merge Down
                  </button>
                )}

                <button
                  type="button"
                  className="icon-btn"
                  disabled={idx === 0}
                  onClick={() => moveParsedChapter(idx, -1)}
                  title="Move up"
                  aria-label={`Move ${displayInfo.badgeLabel} up`}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={idx === parsedList.length - 1}
                  onClick={() => moveParsedChapter(idx, 1)}
                  title="Move down"
                  aria-label={`Move ${displayInfo.badgeLabel} down`}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={parsedList.length <= 1}
                  onClick={() =>
                    setParsedList((prev) => renumberChapters(prev.filter((_, i) => i !== idx)))
                  }
                  title="Remove"
                  aria-label={`Remove ${displayInfo.badgeLabel}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {isExpanded && (
              <div className="review-chapter-editor">
                <div className="review-split-bar">
                  <span>
                    Click inside the chapter text below to set a split point, then click{' '}
                    <strong>Split at Cursor</strong>.
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleSplitParsedAtCursor(idx, ch.id)}
                  >
                    <Scissors size={14} />
                    Split at Cursor
                  </button>
                </div>
                <textarea
                  ref={(el) => {
                    textareaRefs.current[ch.id] = el;
                  }}
                  className="textarea-input"
                  style={{ minHeight: 200 }}
                  value={ch.raw_text}
                  onChange={(e) => {
                    const val = e.target.value;
                    setParsedList((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, raw_text: val } : item))
                    );
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-chapter-modal-title"
      onClick={() => !busy && onCancel()}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="add-chapter-modal-title">Add Next Chapter(s)</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--ink-muted)', marginTop: 2 }}>
              Append one or multiple chapters to <strong>{bookTitle}</strong> — upload a multi-chapter
              book file, multiple chapter PDFs, or pasted text.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {existingChapters.length > 0 && (
            <div className="detection-mode-panel compact" style={{ marginBottom: 4 }}>
              <div className="detection-mode-label">Where to Add Chapters</div>
              <div
                className="detection-mode-options"
                role="radiogroup"
                aria-label="Chapter insert position"
              >
                <button
                  type="button"
                  role="radio"
                  id="insert-pos-end"
                  aria-checked={insertPosition === 'end'}
                  disabled={busy}
                  className={`detection-mode-card ${insertPosition === 'end' ? 'active' : ''}`}
                  onClick={() => handleChangeInsertPosition('end')}
                >
                  <div>
                    <div className="detection-mode-title">Add to End</div>
                    <div className="detection-mode-desc">
                      Append after{' '}
                      <strong>
                        {existingChapters[existingChapters.length - 1]?.title ||
                          `Chapter ${existingChapters.length}`}
                      </strong>{' '}
                      (starting at Ch. {endChapterNumber}).
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  id="insert-pos-front"
                  aria-checked={insertPosition === 'front'}
                  disabled={busy}
                  className={`detection-mode-card ${insertPosition === 'front' ? 'active' : ''}`}
                  onClick={() => handleChangeInsertPosition('front')}
                >
                  <div>
                    <div className="detection-mode-title">Insert at Front</div>
                    <div className="detection-mode-desc">
                      Insert before{' '}
                      <strong>{existingChapters[0]?.title || 'Chapter 1'}</strong> and shift
                      existing chapter numbers forward automatically.
                    </div>
                  </div>
                </button>
              </div>

              {insertPosition === 'front' && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.82rem',
                    color: 'var(--ink-secondary)',
                    cursor: 'pointer',
                    marginTop: 2,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={shiftExistingTitles}
                    disabled={busy}
                    onChange={(e) => setShiftExistingTitles(e.target.checked)}
                  />
                  <span>
                    Also shift existing <code>Chapter N</code> titles forward when inserting
                    numbered chapters (leave unchecked for a Prologue or if existing titles already
                    have their final numbers).
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="ingest-tabs" style={{ marginBottom: 4 }}>
            <button
              type="button"
              className={`ingest-tab ${mode === 'paste' ? 'active' : ''}`}
              onClick={() => {
                setMode('paste');
                setError('');
                setSplitHint('');
              }}
            >
              <TypeIcon size={15} />
              Paste Chapter Text
            </button>
            <button
              type="button"
              className={`ingest-tab ${mode === 'file' ? 'active' : ''}`}
              onClick={() => {
                setMode('file');
                setError('');
                setSplitHint('');
              }}
            >
              <FileUp size={15} />
              Upload File(s) (.pdf, .epub, .mobi, .azw3, .docx)
            </button>
          </div>

          {error && <div className="banner banner-error" style={{ marginBottom: 0 }}>{error}</div>}

          {mode === 'paste' ? (
            showingReviewList ? (
              renderReviewList()
            ) : (
              <>
                <div className="field-group">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <label className="field-label" htmlFor="add-chapter-title">
                      Chapter / Section Title (for single chapter)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="chapter-jump-chip"
                        onClick={() => setTitle(suggestedTitle)}
                      >
                        {suggestedTitle}
                      </button>
                      <button
                        type="button"
                        className="chapter-jump-chip"
                        onClick={() => setTitle('Prologue')}
                      >
                        Prologue
                      </button>
                      <button
                        type="button"
                        className="chapter-jump-chip"
                        onClick={() => setTitle('Epilogue')}
                      >
                        Epilogue
                      </button>
                    </div>
                  </div>
                  <input
                    id="add-chapter-title"
                    className="text-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`e.g., ${suggestedTitle}: Into the Storm`}
                  />
                </div>

                <div className="field-group">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <label className="field-label" htmlFor="add-chapter-raw-text">
                      Chapter Text (or paste multiple chapters with headings / [9])
                    </label>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!rawText.trim() || busy}
                      onClick={handleDetectPastedChapters}
                    >
                      <Scissors size={14} />
                      Detect Chapters &amp; Review
                    </button>
                  </div>
                  <textarea
                    id="add-chapter-raw-text"
                    className="textarea-input"
                    style={{ minHeight: 230 }}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste the next chapter (or multiple chapters) here…"
                  />
                </div>
              </>
            )
          ) : (
            <div>
              <PdfDetectionModeControl
                compact
                value={chapterDetectionMode}
                disabled={busy}
                label={
                  parsingStatus
                    ? 'Scanning PDF page formatting…'
                    : showingReviewList
                      ? 'Switch PDF Chapter Detection Format'
                      : 'PDF Chapter Break Format (single-file multi-chapter PDFs)'
                }
                onChange={(nextMode) => {
                  setChapterDetectionMode(nextMode);
                  if (
                    showingReviewList &&
                    lastFiles.length === 1 &&
                    lastFiles[0]?.name?.toLowerCase().endsWith('.pdf')
                  ) {
                    handleFilesSelected(lastFiles, nextMode);
                  }
                }}
              />
              {!showingReviewList ? (
                <div
                  className="upload-dropzone"
                  style={{ padding: '32px 20px' }}
                  onClick={() => !parsingStatus && fileInputRef.current?.click()}
                >
                  {parsingStatus ? (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <Loader2 size={28} className="spin" style={{ color: 'var(--accent-primary)' }} />
                      <strong>{parsingStatus}</strong>
                    </div>
                  ) : (
                    <>
                      <div className="empty-state-icon">
                        <FileText size={24} />
                      </div>
                      <h3>Click to upload a multi-chapter file or multiple chapter files</h3>
                      <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: 6 }}>
                        Upload one PDF/EPUB/MOBI/AZW3/DOCX/TXT containing multiple chapters (it will
                        split and let you review/edit/merge them), or select multiple chapter files at
                        once.
                      </p>
                    </>
                  )}
                </div>
              ) : (
                renderReviewList()
              )}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_FILE_EXTENSIONS}
                style={{ display: 'none' }}
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  if (files.length > 0) handleFilesSelected(files);
                }}
              />
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              id="append-chapter-save-btn"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => handleSubmit(false)}
            >
              {savingMode === 'save' ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
              {insertPosition === 'front' ? 'Insert at Front' : 'Add to Book'}
            </button>
            <button
              type="button"
              id="append-chapter-analyze-btn"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => handleSubmit(true)}
            >
              {savingMode === 'analyze' ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Sparkles size={15} />
              )}
              {insertPosition === 'front' ? 'Insert & Analyze Now' : 'Add & Analyze Now'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
