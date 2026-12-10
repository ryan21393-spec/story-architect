import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Trash2, X } from 'lucide-react';
import {
  GOOGLE_APPS_SCRIPT_CODE,
  getConfiguredGoogleClientId,
  getStoredAppsScriptUrl,
  getStoredGoogleClientId,
  setStoredAppsScriptUrl,
  setStoredGoogleClientId,
} from '../utils/openInGoogleDocs.ts';

export default function GoogleDocsConfigModal({ isOpen, onClose, onSaved }) {
  const [appsScriptDraft, setAppsScriptDraft] = useState('');
  const [clientIdDraft, setClientIdDraft] = useState('');
  const [scriptCopied, setScriptCopied] = useState(false);
  const [originCopied, setOriginCopied] = useState(false);
  const [validationError, setValidationError] = useState('');

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://your-app-domain.com';

  useEffect(() => {
    if (!isOpen) return;
    setAppsScriptDraft(getStoredAppsScriptUrl() || '');
    setClientIdDraft(getStoredGoogleClientId() || getConfiguredGoogleClientId() || '');
    setScriptCopied(false);
    setOriginCopied(false);
    setValidationError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (event) => {
    event.preventDefault();
    const cleanScriptUrl = appsScriptDraft.trim();
    if (cleanScriptUrl && !cleanScriptUrl.startsWith('https://script.google.com/macros/')) {
      setValidationError(
        'Apps Script URL must start with https://script.google.com/macros/ (from Deploy → Web app).'
      );
      return;
    }
    if (cleanScriptUrl && /\/dev(?:$|\?)/i.test(cleanScriptUrl)) {
      setValidationError(
        'That is a /dev test URL. Copy the Web app URL ending in /exec from Deploy → Manage deployments.'
      );
      return;
    }

    setValidationError('');
    setStoredAppsScriptUrl(cleanScriptUrl);
    setStoredGoogleClientId(clientIdDraft.trim());
    onSaved?.();
    onClose();
  };

  const handleClear = () => {
    setStoredAppsScriptUrl('');
    setStoredGoogleClientId('');
    setAppsScriptDraft('');
    setClientIdDraft('');
    setValidationError('');
    onSaved?.();
    onClose();
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
      setScriptCopied(true);
      setTimeout(() => setScriptCopied(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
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
      <div className="modal-card workshop-modal-card" style={{ maxWidth: 680, maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="workshop-modal-eyebrow">
              <FileText size={16} aria-hidden="true" />
              Zero-Paste, 1-Click Google Docs
            </span>
            <h2 id="google-docs-config-title" className="modal-title">
              Auto-Populate Google Docs Setup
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
            <strong>Why was docs.new empty?</strong> Browser security forbids external websites from
            auto-pasting into <code>docs.new</code>. Connecting either option once lets him click{' '}
            <strong>Open in Google Docs</strong> and open a{' '}
            <strong>pre-populated Google Doc in 1 click</strong> with zero pasting or extra keys.
          </div>

          {/* Option A: Recommended 60-second Apps Script Web App */}
          <div
            style={{
              padding: 16,
              borderRadius: 10,
              border: '2px solid #047857',
              background: '#f0fdfa',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <strong style={{ color: '#064e3b', fontSize: '1rem' }}>
              Option A (Recommended — Fastest, No Sign-In Popups): Google Apps Script
            </strong>
            <ol style={{ margin: 0, paddingLeft: 20, color: '#134e4a', fontSize: '0.92rem', lineHeight: 1.55 }}>
              <li>
                Open{' '}
                <a
                  href="https://script.new"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontWeight: 700, color: '#065f46', textDecoration: 'underline' }}
                >
                  script.new <ExternalLink size={13} style={{ display: 'inline' }} />
                </a>{' '}
                in his Google account, delete the starter code, and paste the script below.
              </li>
              <li>
                Click the <strong>Deploy</strong> button (not Share) → <strong>New deployment</strong>{' '}
                → gear icon → <strong>Web app</strong>.
              </li>
              <li>
                Set <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>{' '}
                (exact option <em>Anyone</em>, not <em>Anyone with Google account</em>), click{' '}
                <strong>Deploy</strong>, approve once, and paste the <code>/exec</code> Web app URL
                below.
              </li>
            </ol>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                id="copy-apps-script-code-btn"
                className="btn btn-primary workshop-action-btn"
                onClick={handleCopyScript}
              >
                {scriptCopied ? <Check size={18} /> : <Copy size={18} />}
                <span>{scriptCopied ? 'Copied Apps Script Code!' : 'Copy Google Apps Script Code'}</span>
              </button>
            </div>

            <div className="form-field">
              <label htmlFor="google-apps-script-url-input" className="form-label">
                Google Apps Script Web App URL (ends with /exec)
              </label>
              <input
                id="google-apps-script-url-input"
                type="url"
                className="form-input workshop-input"
                value={appsScriptDraft}
                onChange={(e) => {
                  setAppsScriptDraft(e.target.value);
                  setValidationError('');
                }}
                placeholder="https://script.google.com/macros/s/.../exec"
              />
            </div>
          </div>

          {/* Option B: Google OAuth Web Client ID */}
          <details
            style={{
              padding: 14,
              borderRadius: 10,
              border: '1.5px solid #a8a29e',
              background: '#faf7f2',
            }}
          >
            <summary style={{ fontWeight: 700, cursor: 'pointer', color: '#1f1b18' }}>
              Option B (Advanced): Google Cloud OAuth Web Client ID
            </summary>
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-field">
                <span className="form-label">Authorized JavaScript Origin (add in Google Cloud)</span>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <code
                    style={{
                      flex: 1,
                      padding: '10px 12px',
                      background: '#ffffff',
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
                />
              </div>
            </div>
          </details>

          {validationError && (
            <div className="workshop-error-banner" role="alert">
              {validationError}
            </div>
          )}

          <div className="modal-actions workshop-modal-actions" style={{ justifyContent: 'space-between' }}>
            <button
              type="button"
              className="btn btn-secondary workshop-action-btn workshop-delete-btn"
              onClick={handleClear}
            >
              <Trash2 size={16} />
              <span>Reset to Clipboard Fallback</span>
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
                <span>Save Auto-Fill Settings</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
