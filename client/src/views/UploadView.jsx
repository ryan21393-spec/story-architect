import { useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  Loader2,
  Sparkles,
  Type as TypeIcon,
} from 'lucide-react';
import { ACCEPTED_FILE_EXTENSIONS, parseUploadedFile } from '../utils/parsers/index.js';
import { splitTextIntoChapters } from '../utils/chapterSplitter.js';
import { ChapterReviewModal } from '../components/ChapterReviewModal.jsx';

export function UploadView({ onBookSaved, onCancel }) {
  const [mode, setMode] = useState('file'); // 'file' | 'paste'
  const [dragging, setDragging] = useState(false);
  const [parsingStatus, setParsingStatus] = useState('');
  const [parseError, setParseError] = useState('');

  // Paste form fields
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteAuthor, setPasteAuthor] = useState('');
  const [pasteText, setPasteText] = useState('');

  // Chapter Review Modal draft state
  const [reviewDraft, setReviewDraft] = useState(null);
  const [savingBook, setSavingBook] = useState(false);
  const [saveError, setSaveError] = useState('');

  const fileInputRef = useRef(null);

  const handleFileSelected = async (file) => {
    if (!file) return;
    setParseError('');
    setSaveError('');
    setParsingStatus(`Inspecting "${file.name}"…`);
    try {
      const parsed = await parseUploadedFile(file, (msg) => setParsingStatus(msg));
      setReviewDraft(parsed);
    } catch (err) {
      setParseError(err.message || 'Could not parse the selected file.');
    } finally {
      setParsingStatus('');
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFileSelected(file);
  };

  const handlePasteAnalyze = () => {
    setParseError('');
    setSaveError('');
    if (!pasteText.trim()) {
      setParseError('Please paste your story or manuscript text first.');
      return;
    }
    const chapters = splitTextIntoChapters(pasteText);
    if (chapters.length === 0) {
      setParseError('Could not detect any readable text to split into chapters.');
      return;
    }
    setReviewDraft({
      title: pasteTitle.trim() || 'Untitled Manuscript',
      author: pasteAuthor.trim(),
      chapters,
    });
  };

  const handleConfirmSave = async (payload) => {
    setSavingBook(true);
    setSaveError('');
    try {
      await onBookSaved(payload);
      setReviewDraft(null);
    } catch (err) {
      setSaveError(err.message || 'Failed to save book to Supabase.');
    } finally {
      setSavingBook(false);
    }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <div className="page-eyebrow">Client-Side Ingestion &amp; Splitting</div>
          <h1>Import a Story or Novel</h1>
          <p className="page-subtitle">
            Parse manuscripts directly in your browser—no file uploads until you review, merge,
            split, and confirm every chapter boundary.
          </p>
        </div>

        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Back to Bookshelf
          </button>
        </div>
      </header>

      <div className="ingest-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          id="tab-upload-file"
          aria-selected={mode === 'file'}
          className={`ingest-tab ${mode === 'file' ? 'active' : ''}`}
          onClick={() => {
            setMode('file');
            setParseError('');
          }}
        >
          <FileUp size={16} />
          Upload File (.pdf, .epub, .mobi, .azw3, .docx)
        </button>

        <button
          type="button"
          role="tab"
          id="tab-paste-text"
          aria-selected={mode === 'paste'}
          className={`ingest-tab ${mode === 'paste' ? 'active' : ''}`}
          onClick={() => {
            setMode('paste');
            setParseError('');
          }}
        >
          <TypeIcon size={16} />
          Paste Raw Text
        </button>
      </div>

      {parseError && <div className="banner banner-error">{parseError}</div>}

      {mode === 'file' ? (
        <div
          className={`upload-dropzone ${dragging ? 'dragging' : ''}`}
          onClick={() => !parsingStatus && fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          {parsingStatus ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <Loader2 size={34} className="spin" style={{ color: 'var(--accent-primary)' }} />
              <h3>{parsingStatus}</h3>
              <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                Extracting text and detecting chapter boundaries locally in your browser…
              </p>
            </div>
          ) : (
            <>
              <div className="empty-state-icon">
                <FileText size={26} />
              </div>
              <h2>Drop your manuscript here, or click to browse</h2>
              <p style={{ color: 'var(--ink-secondary)', marginTop: 8 }}>
                Chapters are automatically detected and opened in an interactive Chapter Review
                modal before saving.
              </p>
              <div className="format-chips">
                <span className="format-chip">PDF (.pdf)</span>
                <span className="format-chip">EPUB (.epub)</span>
                <span className="format-chip">Kindle (.mobi / .azw3)</span>
                <span className="format-chip">MS Word (.docx)</span>
                <span className="format-chip">Plain Text (.txt / .md)</span>
              </div>
              <p className="drm-note">
                <strong>Note:</strong> Kindle <code>.mobi</code> and <code>.azw3</code> files must
                be <strong>DRM-free</strong>.
              </p>
            </>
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
      ) : (
        <div className="form-panel">
          <div className="form-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="paste-book-title">
                Story Title
              </label>
              <input
                id="paste-book-title"
                className="text-input"
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="e.g., The Lighthouse of Ashpoint"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="paste-book-author">
                Author (optional)
              </label>
              <input
                id="paste-book-author"
                className="text-input"
                type="text"
                value={pasteAuthor}
                onChange={(e) => setPasteAuthor(e.target.value)}
                placeholder="Author name"
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="paste-raw-text">
              Full Story or Manuscript Text
            </label>
            <textarea
              id="paste-raw-text"
              className="textarea-input"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Chapter 1: The Arrival\n\nPaste your complete story here. Headings such as "Chapter 1", "CHAPTER IV", "Prologue", "Part I", or "Epilogue" are detected automatically…'}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              id="detect-chapters-btn"
              className="btn btn-primary"
              onClick={handlePasteAnalyze}
            >
              <Sparkles size={16} />
              Detect Chapters &amp; Review
            </button>
          </div>
        </div>
      )}

      {reviewDraft && (
        <ChapterReviewModal
          initialTitle={reviewDraft.title}
          initialAuthor={reviewDraft.author}
          initialChapters={reviewDraft.chapters}
          saving={savingBook}
          error={saveError}
          onCancel={() => !savingBook && setReviewDraft(null)}
          onConfirmSave={handleConfirmSave}
        />
      )}
    </section>
  );
}
