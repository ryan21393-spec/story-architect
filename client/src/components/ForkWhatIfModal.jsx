import React, { useEffect, useState } from 'react';
import { GitBranch, Loader2, X } from 'lucide-react';

export default function ForkWhatIfModal({
  book,
  chapter,
  isOpen,
  isSubmitting,
  error,
  onClose,
  onConfirm,
}) {
  const [title, setTitle] = useState('');
  const [whatIfPremise, setWhatIfPremise] = useState('');

  useEffect(() => {
    if (!isOpen || !book || !chapter) return;
    setTitle(`${book.title} — What-If (Ch. ${chapter.chapter_number})`);
    setWhatIfPremise('');
  }, [isOpen, book, chapter]);

  if (!isOpen || !book || !chapter) return null;

  const baselineCount = Math.max(0, Number(chapter.chapter_number || 1) - 1);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!whatIfPremise.trim() || isSubmitting) return;
    onConfirm({
      forkChapterNumber: chapter.chapter_number,
      title: title.trim() || `${book.title} — What-If (Ch. ${chapter.chapter_number})`,
      whatIfPremise: whatIfPremise.trim(),
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fork-what-if-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="modal-card workshop-modal-card">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="workshop-modal-eyebrow">
              <GitBranch size={16} aria-hidden="true" />
              What-If Story Branch
            </span>
            <h2 id="fork-what-if-title" className="modal-title">
              Branch from Chapter {chapter.chapter_number}
              {chapter.title ? `: ${chapter.title}` : ''}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost workshop-icon-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close What-If modal"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="workshop-modal-form">
          <div className="workshop-baseline-summary" role="note">
            <strong>Read-only Canonical Baseline:</strong>{' '}
            {baselineCount === 0
              ? 'This branch diverges from Chapter 1 with fresh Workshop notes.'
              : `Chapters 1–${baselineCount} and their characters, settings, and rolling state will be preserved as read-only history while you workshop Chapter ${chapter.chapter_number} onward.`}
          </div>

          <div className="form-field">
            <label htmlFor="fork-branch-title" className="form-label">
              Branched Workshop Title
            </label>
            <input
              id="fork-branch-title"
              type="text"
              className="form-input workshop-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
              placeholder={`${book.title} — What-If (Ch. ${chapter.chapter_number})`}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="fork-what-if-premise" className="form-label">
              What-If Divergence Premise
            </label>
            <textarea
              id="fork-what-if-premise"
              className="form-textarea workshop-textarea"
              rows={4}
              value={whatIfPremise}
              onChange={(e) => setWhatIfPremise(e.target.value)}
              disabled={isSubmitting}
              placeholder={`What changes at Chapter ${chapter.chapter_number}? Example: "What if the envoy arrived a day early and exposed the ambush before the banquet?"`}
              required
              autoFocus
            />
          </div>

          {error && (
            <div className="workshop-error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions workshop-modal-actions">
            <button
              type="button"
              className="btn btn-secondary workshop-action-btn"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              id="confirm-fork-what-if-btn"
              className="btn btn-primary workshop-action-btn"
              disabled={isSubmitting || !whatIfPremise.trim()}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={18} className="spin" />
                  Creating Branch...
                </>
              ) : (
                <>
                  <GitBranch size={18} />
                  Create Workshop Branch
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
