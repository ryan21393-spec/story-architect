import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Image as ImageIcon,
  Loader2,
  Lock,
  Sparkles,
  Unlock,
  Upload,
} from 'lucide-react';
import { buildFullImagePrompt } from '../utils/imagePrompts.js';

export function VisualCard({
  entity,
  title,
  subtitle,
  entityType = 'setting',
  entityDescription = '',
  isNew = false,
  isReusedPortrait = false,
  variantBadge = '',
  visualPrompt,
  children,
  aiGenUnlocked = false,
  generating = false,
  uploading = false,
  locking = false,
  onGenerateImage,
  onUploadImage,
  onToggleImageLock,
  onPromptCopied,
}) {
  const canonicalPrompt = visualPrompt || entity?.visual_prompt || '';
  const [promptOpen, setPromptOpen] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState(canonicalPrompt);
  const [promptCopied, setPromptCopied] = useState(false);
  const [localError, setLocalError] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    setDraftPrompt(canonicalPrompt);
    setLocalError('');
    setPromptCopied(false);
  }, [entity?.id, canonicalPrompt]);

  const effectivePrompt = draftPrompt || canonicalPrompt;
  const imageUrl = entity?.image_url || null;
  const isCustom = Boolean(entity?.is_custom_image);
  const isLocked = Boolean(entity?.metadata_json?.imageLocked);
  const busy = generating || uploading || locking;

  const handleGenerate = async () => {
    if (!entity?.id || isLocked || !aiGenUnlocked) return;
    setLocalError('');
    try {
      await onGenerateImage(entity.id, effectivePrompt);
    } catch (err) {
      setLocalError(err.message || 'Image generation failed.');
    }
  };

  const handleCopyPrompt = async () => {
    setLocalError('');
    const assembledPrompt = buildFullImagePrompt({
      entity,
      name: title,
      entityType,
      visualPrompt: effectivePrompt,
      description: entityDescription,
    });
    if (!assembledPrompt) return;
    try {
      await navigator.clipboard.writeText(assembledPrompt);
      setPromptCopied(true);
      onPromptCopied?.(title || entity?.name || 'card');
      setTimeout(() => setPromptCopied(false), 2500);
    } catch {
      setLocalError('Clipboard copy failed in this browser.');
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !entity?.id || isLocked) return;
    setLocalError('');
    try {
      await onUploadImage(entity.id, file);
    } catch (err) {
      setLocalError(err.message || 'Image upload failed.');
    }
  };

  const handleToggleLock = async () => {
    if (!entity?.id || !onToggleImageLock || busy) return;
    setLocalError('');
    try {
      await onToggleImageLock(entity.id, !isLocked);
    } catch (err) {
      setLocalError(err.message || 'Could not update image lock.');
    }
  };

  const mediaRatioClass =
    entityType === 'character' || entityType === 'character_variant'
      ? 'portrait'
      : entityType === 'item' || entityType === 'achievement'
        ? 'square'
        : '';

  return (
    <article className="visual-card">
      <div className={`visual-card-media ${mediaRatioClass}`}>
        {imageUrl ? (
          <img src={imageUrl} alt={title} loading="lazy" />
        ) : (
          <div className="visual-card-placeholder">
            <ImageIcon size={26} />
            <p>{effectivePrompt || 'Ready for editorial artwork generation or custom upload.'}</p>
          </div>
        )}

        <div className="visual-card-overlay-badges">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {isNew && <span className="badge badge-new">NEW</span>}
            {variantBadge && <span className="badge badge-main-plot">{variantBadge}</span>}
            {isReusedPortrait && imageUrl && (
              <span className="badge badge-reused">Established Portrait</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {isLocked && imageUrl && (
              <span className="badge badge-locked" title="Locked against accidental replacement">
                <Lock size={11} />
                Locked
              </span>
            )}
            {isCustom && <span className="badge badge-custom">Custom</span>}
          </div>
        </div>
      </div>

      <div className="visual-card-body">
        <div className="visual-card-heading">
          <div>
            <h3 className="visual-card-title">{title}</h3>
            {subtitle && (
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {children}

        {effectivePrompt && (
          <div className="prompt-disclosure">
            <button
              type="button"
              className="prompt-toggle"
              onClick={() => setPromptOpen((v) => !v)}
            >
              {promptOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              Visual Prompt
            </button>
            {promptOpen && (
              <textarea
                className="prompt-editor"
                value={draftPrompt}
                disabled={isLocked}
                onChange={(e) => setDraftPrompt(e.target.value)}
                placeholder="Describe lighting, composition, clothing, or canonical book details…"
              />
            )}
          </div>
        )}

        {localError && (
          <div className="banner banner-error" style={{ padding: '8px 10px', marginBottom: 0 }}>
            {localError}
          </div>
        )}

        {(entity?.id || effectivePrompt) && (
          <div className="visual-card-actions">
            {entity?.id && aiGenUnlocked && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || isLocked}
                onClick={handleGenerate}
                title={isLocked ? 'Unlock image before regenerating' : undefined}
              >
                {generating ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                {generating ? 'Generating…' : imageUrl ? 'Regenerate' : 'Generate Image'}
              </button>
            )}

            {!aiGenUnlocked && (
              <button
                type="button"
                className={`btn btn-sm ${promptCopied ? 'btn-locked' : 'btn-primary'}`}
                onClick={handleCopyPrompt}
                title="Copy full assembled prompt (name, description, and style tags) for external generation"
              >
                {promptCopied ? <Check size={14} /> : <Copy size={14} />}
                {promptCopied ? 'Prompt Copied!' : 'Copy Image Prompt'}
              </button>
            )}

            {entity?.id && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy || isLocked}
                  onClick={() => fileInputRef.current?.click()}
                  title={isLocked ? 'Unlock image before replacing' : undefined}
                >
                  {uploading ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                  {uploading ? 'Uploading…' : 'Replace / Upload'}
                </button>

                {imageUrl && onToggleImageLock && (
                  <button
                    type="button"
                    className={`btn btn-sm ${isLocked ? 'btn-locked' : 'btn-secondary'}`}
                    disabled={busy}
                    onClick={handleToggleLock}
                    aria-pressed={isLocked}
                    title={
                      isLocked
                        ? 'Image is locked — click to unlock'
                        : 'Lock this image so it cannot be accidentally replaced'
                    }
                  >
                    {locking ? (
                      <Loader2 size={14} className="spin" />
                    ) : isLocked ? (
                      <Unlock size={14} />
                    ) : (
                      <Lock size={14} />
                    )}
                    {locking ? 'Saving…' : isLocked ? 'Unlock' : 'Lock'}
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
