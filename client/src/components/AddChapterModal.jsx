import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FileText,
  FileUp,
  Loader2,
  Plus,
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
  getNextLogicalChapterTitle,
  splitTextIntoChapters,
} from '../utils/chapterSplitter.js';
import { PdfDetectionModeControl } from './PdfDetectionModeControl.jsx';

export function AddChapterModal({
  bookTitle,
  existingChapters = [],
  onCancel,
  onAddChapters,
}) {
  const suggestedTitle = getNextLogicalChapterTitle(existingChapters);

  const [mode, setMode] = useState('paste'); // 'paste' | 'file'
  const [chapterDetectionMode, setChapterDetectionMode] = useState('standard');
  const [lastFiles, setLastFiles] = useState([]);
  const [title, setTitle] = useState(suggestedTitle);
  const [rawText, setRawText] = useState('');
  const [parsedList, setParsedList] = useState(null); // null when pasting single, or array from file/multi-split
  const [parsingStatus, setParsingStatus] = useState('');
  const [error, setError] = useState('');
  const [savingMode, setSavingMode] = useState(''); // '' | 'save' | 'analyze'
  const fileInputRef = useRef(null);

  const handleFilesSelected = async (fileList, overrideMode = null) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;
    const activeMode = overrideMode || chapterDetectionMode;
    setLastFiles(files);
    setError('');
    setParsingStatus(
      files.length === 1 ? `Reading "${files[0].name}"…` : `Reading ${files.length} files…`
    );
    try {
      const parsed = await parseMultipleUploadedFiles(
        files,
        (msg) => setParsingStatus(msg),
        { chapterDetectionMode: activeMode }
      );
      const list = (parsed.chapters || []).map((ch, idx) => ({
        title:
          parsed.chapters.length === 1 && ch.title === 'Chapter 1'
            ? suggestedTitle
            : ch.title || `Chapter ${existingChapters.length + idx + 1}`,
        raw_text: ch.raw_text,
      }));
      setParsedList(list);
    } catch (err) {
      setError(err.message || 'Could not parse file(s).');
    } finally {
      setParsingStatus('');
    }
  };

  const moveParsedChapter = (index, delta) => {
    setParsedList((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const buildChaptersPayload = () => {
    if (mode === 'file') {
      if (!parsedList || parsedList.length === 0) {
        throw new Error('Please upload one or more files first.');
      }
      return parsedList
        .map((c, idx) => ({
          title: c.title.trim() || `Chapter ${existingChapters.length + idx + 1}`,
          raw_text: c.raw_text.trim(),
        }))
        .filter((c) => c.raw_text.length > 0);
    }

    if (!rawText.trim()) {
      throw new Error('Please paste the chapter text.');
    }

    const detected = splitTextIntoChapters(rawText);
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

    setSavingMode(analyzeAfter ? 'analyze' : 'save');
    try {
      await onAddChapters(payload, { analyzeAfter });
    } catch (err) {
      setError(err.message || 'Failed to add chapter(s).');
      setSavingMode('');
    }
  };

  const busy = Boolean(savingMode) || Boolean(parsingStatus);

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
              Append one or multiple chapters to <strong>{bookTitle}</strong>.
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
          <div className="ingest-tabs" style={{ marginBottom: 4 }}>
            <button
              type="button"
              className={`ingest-tab ${mode === 'paste' ? 'active' : ''}`}
              onClick={() => {
                setMode('paste');
                setError('');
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
              }}
            >
              <FileUp size={15} />
              Upload File(s) (.pdf, .epub, .mobi, .azw3, .docx)
            </button>
          </div>

          {error && <div className="banner banner-error" style={{ marginBottom: 0 }}>{error}</div>}

          {mode === 'paste' ? (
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
                    Chapter / Section Title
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
                <label className="field-label" htmlFor="add-chapter-raw-text">
                  Chapter Text (or paste multiple chapters with headings)
                </label>
                <textarea
                  id="add-chapter-raw-text"
                  className="textarea-input"
                  style={{ minHeight: 230 }}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste the next chapter here…"
                />
              </div>
            </>
          ) : (
            <div>
              <PdfDetectionModeControl
                compact
                value={chapterDetectionMode}
                disabled={busy}
                onChange={(nextMode) => {
                  setChapterDetectionMode(nextMode);
                  if (
                    parsedList &&
                    lastFiles.length === 1 &&
                    lastFiles[0]?.name?.toLowerCase().endsWith('.pdf')
                  ) {
                    handleFilesSelected(lastFiles, nextMode);
                  }
                }}
              />
              {!parsedList ? (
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
                      <h3>Click to select one or multiple chapter files</h3>
                      <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: 6 }}>
                        Select multiple PDFs at once (one per chapter) or a single multi-chapter
                        PDF, EPUB, DRM-free Kindle (.mobi / .azw3), Word (.docx), or text file.
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div className="review-chapter-list">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                      Ready to append <strong>{parsedList.length}</strong> section
                      {parsedList.length === 1 ? '' : 's'}:
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setParsedList(null)}
                    >
                      Choose Different Files
                    </button>
                  </div>
                  {parsedList.map((ch, idx) => (
                    <div key={idx} className="review-chapter-item">
                      <div className="review-chapter-row">
                        <span className="review-chapter-num">+{idx + 1}</span>
                        <input
                          type="text"
                          className="review-chapter-title-input"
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
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={idx === 0}
                            onClick={() => moveParsedChapter(idx, -1)}
                            title="Move up"
                            aria-label="Move chapter up"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={idx === parsedList.length - 1}
                            onClick={() => moveParsedChapter(idx, 1)}
                            title="Move down"
                            aria-label="Move chapter down"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={parsedList.length <= 1}
                            onClick={() =>
                              setParsedList((prev) => prev.filter((_, i) => i !== idx))
                            }
                            title="Remove"
                            aria-label="Remove chapter"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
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
              Add to Book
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
              Add &amp; Analyze Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
