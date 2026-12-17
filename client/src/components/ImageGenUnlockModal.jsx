import React, { useEffect, useState } from 'react';
import { Check, Loader2, Lock, Unlock, X } from 'lucide-react';

export default function ImageGenUnlockModal({
  isOpen,
  isUnlocked,
  onClose,
  onUnlock,
  onLock,
}) {
  const [passwordDraft, setPasswordDraft] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPasswordDraft('');
    setError('');
    setVerifying(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!passwordDraft.trim() || verifying) return;
    setError('');
    setVerifying(true);
    try {
      await onUnlock(passwordDraft.trim());
      onClose();
    } catch (err) {
      setError(err.message || 'Incorrect password. AI image generation remains locked.');
    } finally {
      setVerifying(false);
    }
  };

  const handleLock = () => {
    onLock?.();
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-image-unlock-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !verifying) onClose();
      }}
    >
      <div className="modal-card workshop-modal-card" style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="workshop-modal-eyebrow">
              {isUnlocked ? <Unlock size={16} aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}
              AI Image Generation Access
            </span>
            <h2 id="ai-image-unlock-title" className="modal-title">
              {isUnlocked ? 'AI Image Generation Unlocked' : 'Unlock AI Image Generation'}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost workshop-icon-btn"
            onClick={onClose}
            disabled={verifying}
            aria-label="Close AI image unlock dialog"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="workshop-modal-form">
          <div className="workshop-baseline-summary" role="note">
            {isUnlocked ? (
              <>
                <strong>Unlocked for this browser session.</strong> You can lock AI image generation
                again anytime, or enter a new password below.
              </>
            ) : (
              <>
                AI image generation is password-protected to prevent unauthorized Gemini quota usage.
                Custom image uploads (<strong>Replace / Upload</strong>),{' '}
                <strong>Copy Image Prompt</strong>, and <strong>Export Image Prompts (JSON)</strong>{' '}
                remain available to everyone.
              </>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="ai-image-gen-password-input" className="form-label">
              {isUnlocked ? 'Replace Session Password (Optional)' : 'Image Generation Password'}
            </label>
            <input
              id="ai-image-gen-password-input"
              type="password"
              className="form-input workshop-input"
              value={passwordDraft}
              onChange={(e) => {
                setPasswordDraft(e.target.value);
                setError('');
              }}
              disabled={verifying}
              placeholder="Enter IMAGE_GEN_PASSWORD"
              autoFocus
              required={!isUnlocked}
            />
          </div>

          {error && (
            <div className="workshop-error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions workshop-modal-actions" style={{ justifyContent: 'space-between' }}>
            {isUnlocked ? (
              <button
                type="button"
                id="lock-ai-gen-confirm-btn"
                className="btn btn-secondary workshop-action-btn workshop-delete-btn"
                onClick={handleLock}
                disabled={verifying}
              >
                <Lock size={16} />
                <span>Lock AI Gen</span>
              </button>
            ) : (
              <span />
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary workshop-action-btn"
                onClick={onClose}
                disabled={verifying}
              >
                Cancel
              </button>
              <button
                type="submit"
                id="unlock-ai-gen-submit-btn"
                className="btn btn-primary workshop-action-btn"
                disabled={verifying || !passwordDraft.trim()}
              >
                {verifying ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    <span>Verifying…</span>
                  </>
                ) : (
                  <>
                    <Check size={18} />
                    <span>Unlock</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
