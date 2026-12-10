import React, { useEffect, useState } from 'react';
import { Check, Copy, FileText, Trash2, X } from 'lucide-react';
import {
  getConfiguredGoogleClientId,
  getStoredGoogleClientId,
  setStoredGoogleClientId,
} from '../utils/openInGoogleDocs.ts';

export default function GoogleDocsConfigModal({ isOpen, onClose, onSaved }) {
  const [clientIdDraft, setClientIdDraft] = useState('');
  const [originCopied, setOriginCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://your-app-domain.com';

  useEffect(() => {
    if (!isOpen) return;
    setClientIdDraft(getStoredGoogleClientId() || getConfiguredGoogleClientId() || '');
    setOriginCopied(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (event) => {
    event.preventDefault();
    setStoredGoogleClientId(clientIdDraft.trim());
    onSaved?.(clientIdDraft.trim());
    onClose();
  };

  const handleClear = () => {
    setStoredGoogleClientId('');
    setClientIdDraft('');
    onSaved?.('');
    onClose();
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setOriginCopied(true);
      setTimeout(() => setOriginCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-docs-config-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card workshop-modal-card">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="workshop-modal-eyebrow">
              <FileText size={16} aria-hidden="true" />
              Direct Google Docs Creation
            </span>
            <h2 id="google-docs-config-title" className="modal-title">
              Auto-Populate Google Docs
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost workshop-icon-btn"
            onClick={onClose}
            aria-label="Close Google Docs setup"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} className="workshop-modal-form">
          <div className="workshop-baseline-summary" role="note">
            <strong>Why was docs.new empty?</strong> Google Docs blocks websites from pasting into{' '}
            <code>docs.new</code> automatically, so zero-auth mode copies your formatted note to the
            clipboard and requires pressing <strong>Ctrl+V</strong> (or <strong>Cmd+V</strong>).
            <br />
            <br />
            To create a <strong>pre-populated Google Doc automatically</strong> in one click, paste a
            Google OAuth Web Client ID below (or set <code>VITE_GOOGLE_CLIENT_ID</code> /{' '}
            <code>GOOGLE_CLIENT_ID</code> in Render).
          </div>

          <div className="form-field">
            <span className="form-label">Authorized JavaScript Origin (add in Google Cloud)</span>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <code
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  background: '#f5f5f4',
                  border: '1.5px solid #a8a29e',
                  borderRadius: 8,
                  fontSize: '0.88rem',
                  wordBreak: 'break-all',
                }}
              >
                {origin}
              </code>
              <button
                type="button"
                className="btn btn-secondary workshop-action-btn"
                onClick={handleCopyOrigin}
              >
                {originCopied ? <Check size={16} /> : <Copy size={16} />}
                <span>{originCopied ? 'Copied Origin' : 'Copy Origin'}</span>
              </button>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="google-oauth-client-id-input" className="form-label">
              Google OAuth 2.0 Web Client ID
            </label>
            <input
              id="google-oauth-client-id-input"
              type="text"
              className="form-input workshop-input"
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder="1234567890-abcdefg.apps.googleusercontent.com"
              autoFocus
            />
          </div>

          <div className="modal-actions workshop-modal-actions" style={{ justifyContent: 'space-between' }}>
            <button
              type="button"
              className="btn btn-secondary workshop-action-btn workshop-delete-btn"
              onClick={handleClear}
            >
              <Trash2 size={16} />
              <span>Use Clipboard Fallback</span>
            </button>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary workshop-action-btn"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                id="save-google-client-id-btn"
                className="btn btn-primary workshop-action-btn"
              >
                <Check size={18} />
                <span>Save Client ID</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
