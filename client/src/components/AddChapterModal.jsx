import { useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  Loader2,
  Plus,
  Sparkles,
  Type as TypeIcon,
  X,
} from 'lucide-react';
import { ACCEPTED_FILE_EXTENSIONS, parseUploadedFile } from '../utils/parsers/index.js';
import {
  countWords,
  getNextLogicalChapterTitle,
  splitTextIntoChapters,
} from '../utils/chapterSplitter.js';

export function AddChapterModal({
  bookTitle,
  existingChapters = [],
  onCancel,
  onAddChapters,
}) {
  const suggestedTitle = getNextLogicalChapterTitle(existingChapters);

  const [mode, setMode] = useState('paste'); // 'paste' | 'file'
  const [title, setTitle] = useState(suggestedTitle);
  const [rawText, setRawText] = useState('');
  const [parsedList, setParsedList] = useState(null); // null when pasting single, or array from file/multi-split
  const [parsingStatus, setParsingStatus] = useState('');
  const [error, setError] = useState('');
  const [savingMode, setSavingMode] = useState(''); // '' | 'save' | 'analyze'
  const fileInputRef = useRef(null);

  const handleFileSelected = async (file) => {
    if (!file) return;
    setError('');
    setParsingStatus(`Reading "${file.name}"…`);
    try {
      const parsed = await parseUploadedFile(file, (msg) => setParsingStatus(msg));
      const list = (parsed.chapters || []).map((ch, idx) => ({
        title:
          parsed.chapters.length === 1 && ch.title === 'Chapter 1'
            ? suggestedTitle
            : ch.title || `Chapter ${existingChapters.length + idx + 1}`,
        raw_text: ch.raw_text,
      }));
      setParsedList(list);
    } catch (err) {
      setError(err.message || 'Could not parse file.');
    } finally {
      setParsingStatus('');
    }
  };

  const buildChaptersPayload = () => {
    if (mode === 'file') {
      if (!parsedList || parsedList.length === 0) {
        throw new Error('Please upload a file first.');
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
            <h2 id="add-chapter-modal-title">Add Next Chapter</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--ink-muted)', marginTop: 2 }}>
              Append a new chapter (or batch of chapters) to <strong>{bookTitle}</strong>.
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
              Upload File (.pdf, .epub, .mobi, .azw3, .docx)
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
                      <h3>Click to choose a file</h3>
                      <p style={{ color: 'var(--ink-secondary)', fontSize: '0.88rem', marginTop: 6 }}>
                        Supports PDF, EPUB, DRM-free Kindle (.mobi / .azw3), Word (.docx), and
                        plain text.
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
                      Detected <strong>{parsedList.length}</strong> section
                      {parsedList.length === 1 ? '' : 's'} to append:
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setParsedList(null)}
                    >
                      Choose Another File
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
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_FILE_EXTENSIONS}
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleFileSelected(file);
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
