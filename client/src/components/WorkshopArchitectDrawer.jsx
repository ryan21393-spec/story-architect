import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Sparkles,
  Swords,
  Wand2,
  X,
} from 'lucide-react';
import MarkdownContent from './MarkdownContent';
import { openNoteInGoogleDocs } from '../utils/openInGoogleDocs.ts';

const WORKFLOW_OPTIONS = [
  {
    id: 'outline',
    label: 'Outline / Choreograph',
    shortLabel: 'Outline / Choreograph',
    description: 'Develop scene structure, sensory details, interiority, and beats.',
  },
  {
    id: 'draft_intake',
    label: 'Draft Intake (Paste Draft)',
    shortLabel: 'Draft Intake',
    description: 'Extract existing architecture or combat flow from a draft before advising next steps.',
  },
  {
    id: 'heavy_editing',
    label: 'Heavy Editing Check',
    shortLabel: 'Heavy Editing',
    description: 'Spot logic breaks or disconnects between internal monologue and action.',
  },
];

const ACTION_LABELS = {
  outline: 'Outline / Choreograph',
  draft_intake: 'Draft Intake',
  heavy_editing: 'Heavy Editing Check',
};

function summarizeCharacterTraits(character) {
  if (!character) return '';
  const parts = [];
  if (character.current_description) {
    parts.push(character.current_description);
  }
  const traits = Array.isArray(character.traits) ? character.traits : [];
  if (traits.length > 0) {
    const traitList = traits
      .map((item) => (typeof item === 'string' ? item : item?.trait || item?.label || ''))
      .filter(Boolean);
    if (traitList.length > 0) {
      parts.push(`Documented traits/abilities: ${traitList.join('; ')}`);
    }
  }
  const titles = Array.isArray(character.titles) ? character.titles : [];
  if (titles.length > 0) {
    parts.push(`Titles: ${titles.join(', ')}`);
  }
  return parts.join('\n');
}

export default function WorkshopArchitectDrawer({
  book,
  chapters = [],
  entities = [],
  activeChapterId,
  isOpen,
  onToggleOpen,
  onGenerate,
  onSaveNote,
  googleDocsConfigured = false,
  onOpenGoogleDocsConfig,
}) {
  const [persona, setPersona] = useState('olivia');
  const [actionType, setActionType] = useState('outline');
  const [selectedChapterId, setSelectedChapterId] = useState(activeChapterId || '');
  const [userPrompt, setUserPrompt] = useState('');
  const [draftText, setDraftText] = useState('');
  const [winnerCharacterId, setWinnerCharacterId] = useState('');
  const [opponentCharacterId, setOpponentCharacterId] = useState('');
  const [opponentCustomPowers, setOpponentCustomPowers] = useState('');

  const [isExpanded, setIsExpanded] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [copied, setCopied] = useState(false);
  const [docsOpening, setDocsOpening] = useState(false);
  const [docsDoneLabel, setDocsDoneLabel] = useState('');
  const [docsToast, setDocsToast] = useState('');
  const [error, setError] = useState('');
  const [previewResult, setPreviewResult] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');

  const characters = useMemo(
    () =>
      (entities || [])
        .filter((e) => (e.entity_type || '').toLowerCase() === 'character')
        .sort((a, b) => (a.canonical_name || a.name || '').localeCompare(b.canonical_name || b.name || '')),
    [entities]
  );

  useEffect(() => {
    if (activeChapterId) {
      setSelectedChapterId(activeChapterId);
    } else if (chapters.length > 0 && !selectedChapterId) {
      setSelectedChapterId(chapters[chapters.length - 1].id);
    }
  }, [activeChapterId, chapters]);

  useEffect(() => {
    if (!book || book.mode !== 'workshop') return;
    if (characters.length > 0 && !winnerCharacterId) {
      setWinnerCharacterId(characters[0].id);
    }
    if (characters.length > 1 && !opponentCharacterId) {
      setOpponentCharacterId(characters[1].id);
    }
  }, [book?.id, book?.mode, characters]);

  // Reset to docked setup view whenever drawer closes or active book changes
  useEffect(() => {
    if (!isOpen) {
      setIsExpanded(false);
    }
  }, [isOpen]);

  useEffect(() => {
    setIsExpanded(false);
    setPreviewResult(null);
    setCopied(false);
    setSavedSuccess(false);
    setDocsDoneLabel('');
    setDocsToast('');
  }, [book?.id]);

  // Allow Escape key to return from full-screen reading view to docked sidebar without discarding output
  useEffect(() => {
    if (!isOpen || !isExpanded) return;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isExpanded]);

  const selectedOpponent = useMemo(
    () => characters.find((c) => c.id === opponentCharacterId) || null,
    [characters, opponentCharacterId]
  );

  const selectedWinner = useMemo(
    () => characters.find((c) => c.id === winnerCharacterId) || null,
    [characters, winnerCharacterId]
  );

  const selectedChapter = useMemo(
    () => chapters.find((ch) => ch.id === selectedChapterId) || null,
    [chapters, selectedChapterId]
  );

  const opponentLoreSummary = useMemo(
    () => summarizeCharacterTraits(selectedOpponent),
    [selectedOpponent]
  );

  useEffect(() => {
    if (persona !== 'chuck') return;
    setOpponentCustomPowers(opponentLoreSummary);
  }, [opponentCharacterId, opponentLoreSummary, persona]);

  if (!book || book.mode !== 'workshop') {
    return null;
  }

  const handleGenerateClick = async (event) => {
    event.preventDefault();
    if (generating) return;

    if (!userPrompt.trim() && !draftText.trim() && persona === 'olivia') {
      setError('Describe your scene goal or paste a draft excerpt for Olivia to analyze.');
      return;
    }

    if (persona === 'chuck' && !winnerCharacterId && !userPrompt.trim() && !draftText.trim()) {
      setError('Select combatants or describe the fight scenario for Chuck to choreograph.');
      return;
    }

    setError('');
    setSavedSuccess(false);
    setCopied(false);
    setDocsDoneLabel('');
    setDocsToast('');
    setGenerating(true);

    try {
      const response = await onGenerate({
        bookId: book.id,
        chapterId: selectedChapterId || null,
        persona,
        actionType,
        userPrompt: userPrompt.trim(),
        draftText: draftText.trim(),
        winnerCharacterId: persona === 'chuck' ? winnerCharacterId || null : null,
        opponentCharacterId: persona === 'chuck' ? opponentCharacterId || null : null,
        opponentCustomPowers: persona === 'chuck' ? opponentCustomPowers.trim() : '',
      });
      setPreviewResult(response);
      setNoteTitle(
        response?.suggestedTitle ||
          `${persona === 'chuck' ? 'Chuck Fight Architecture' : 'Olivia Novel Architecture'}`
      );
      setIsExpanded(true);
    } catch (err) {
      setError(err.message || 'Workshop generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveClick = async () => {
    if (!previewResult?.outputMarkdown || saving) return;
    setError('');
    setSaving(true);
    try {
      await onSaveNote({
        bookId: book.id,
        chapterId: selectedChapterId || null,
        persona: previewResult.persona || persona,
        actionType: previewResult.actionType || actionType,
        title: noteTitle.trim() || previewResult.suggestedTitle || 'Workshop Note',
        inputPayload: {
          userPrompt: userPrompt.trim(),
          draftText: draftText.trim(),
          winnerCharacterId: persona === 'chuck' ? winnerCharacterId || null : null,
          opponentCharacterId: persona === 'chuck' ? opponentCharacterId || null : null,
          opponentCustomPowers: persona === 'chuck' ? opponentCustomPowers.trim() : '',
        },
        outputMarkdown: previewResult.outputMarkdown,
      });
      setSavedSuccess(true);
    } catch (err) {
      setError(err.message || 'Failed to save workshop note.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!previewResult?.outputMarkdown) return;
    const headerTitle = noteTitle.trim();
    const markdownText = headerTitle
      ? `# ${headerTitle}\n\n${previewResult.outputMarkdown}`
      : previewResult.outputMarkdown;
    try {
      await navigator.clipboard.writeText(markdownText);
      setError('');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard copy failed in this browser.');
    }
  };

  const handleOpenInGoogleDocs = async () => {
    if (!previewResult?.outputMarkdown || docsOpening) return;
    setError('');
    setDocsOpening(true);

    const chapterLabel = selectedChapter
      ? `Chapter ${selectedChapter.chapter_number}${selectedChapter.title ? `: ${selectedChapter.title}` : ''}`
      : book?.fork_chapter_number
        ? `What-If Branch (Ch. ${book.fork_chapter_number}+)`
        : 'Book Workshop';

    try {
      const result = await openNoteInGoogleDocs({
        bookTitle: book?.title || 'Story Architect',
        chapterLabel,
        persona: previewResult.persona || persona,
        noteTitle: noteTitle.trim() || previewResult.suggestedTitle || 'Workshop Note',
        markdownContent: previewResult.outputMarkdown,
      });
      setDocsDoneLabel(result.buttonLabel);
      setTimeout(() => {
        setDocsDoneLabel((prev) => (prev === result.buttonLabel ? '' : prev));
      }, 4500);

      if (result.toastMessage) {
        setDocsToast(result.toastMessage);
        setTimeout(() => {
          setDocsToast((prev) => (prev === result.toastMessage ? '' : prev));
        }, 9000);
      }
    } catch (err) {
      setError(err.message || 'Could not open note in Google Docs.');
    } finally {
      setDocsOpening(false);
    }
  };

  const activeOutputPersona = previewResult?.persona || persona;
  const activeOutputAction = previewResult?.actionType || actionType;
  const showReadingMode = Boolean(isExpanded && previewResult?.outputMarkdown);

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          id="open-workshop-drawer-edge-btn"
          className="workshop-edge-toggle"
          onClick={() => onToggleOpen(true)}
          aria-expanded="false"
          aria-controls="workshop-architect-drawer"
          title="Open AI Architect Side Panel"
        >
          <Sparkles size={20} aria-hidden="true" />
          <span>AI Architect</span>
        </button>
      )}

      <aside
        id="workshop-architect-drawer"
        className={`workshop-drawer ${isOpen ? 'open' : ''} ${isExpanded ? 'expanded' : ''}`}
        aria-label="AI Story & Fight Architect Panel"
        aria-hidden={!isOpen}
      >
        <div className="workshop-drawer-header">
          <div className="workshop-drawer-title-wrap">
            <div className="workshop-drawer-eyebrow-row">
              <span className="workshop-drawer-badge">Workshop Mode</span>
              {(showReadingMode || previewResult?.outputMarkdown) && (
                <span className={`workshop-persona-pill ${activeOutputPersona}`}>
                  {activeOutputPersona === 'chuck' ? (
                    <Swords size={14} aria-hidden="true" />
                  ) : (
                    <Wand2 size={14} aria-hidden="true" />
                  )}
                  {activeOutputPersona === 'chuck'
                    ? 'Chuck (Fight Architect)'
                    : 'Olivia (Novel Architect)'}
                </span>
              )}
              {isExpanded && (
                <span className="workshop-esc-hint" aria-label="Press Escape to dock to sidebar">
                  ESC to dock
                </span>
              )}
            </div>
            <h2 className="workshop-drawer-title">
              {showReadingMode ? 'AI Architect Reading View' : 'AI Architect'}
            </h2>
          </div>

          <div className="workshop-header-actions">
            <button
              type="button"
              id="toggle-expand-workshop-btn"
              className="btn btn-secondary workshop-expand-btn"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-pressed={isExpanded}
              aria-label={isExpanded ? 'Dock to Sidebar' : 'Expand Full Screen'}
            >
              {isExpanded ? (
                <>
                  <Minimize2 size={18} aria-hidden="true" />
                  <span>Dock to Sidebar</span>
                </>
              ) : (
                <>
                  <Maximize2 size={18} aria-hidden="true" />
                  <span>Expand Full Screen</span>
                </>
              )}
            </button>

            <button
              type="button"
              id="close-workshop-drawer-btn"
              className="btn btn-secondary workshop-close-btn"
              onClick={() => onToggleOpen(false)}
              aria-label="Collapse AI Architect Panel"
            >
              <ChevronRight size={18} aria-hidden="true" />
              <span>Hide Panel</span>
            </button>
          </div>
        </div>

        <div className={`workshop-drawer-body ${isExpanded ? 'is-expanded' : ''}`}>
          {docsToast && (
            <div className="workshop-toast-banner" role="status" aria-live="polite">
              <div className="workshop-toast-content">
                <FileText size={20} aria-hidden="true" />
                <span>{docsToast}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {!googleDocsConfigured && onOpenGoogleDocsConfig && (
                  <button
                    type="button"
                    className="btn btn-secondary workshop-toast-dismiss"
                    onClick={onOpenGoogleDocsConfig}
                  >
                    <span>Enable 1-Click Auto-Fill</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary workshop-toast-dismiss"
                  onClick={() => setDocsToast('')}
                  aria-label="Dismiss notification"
                >
                  <X size={18} aria-hidden="true" />
                  <span>Dismiss</span>
                </button>
              </div>
            </div>
          )}

          {showReadingMode ? (
            <div className="workshop-reading-container" aria-live="polite">
              <div className="workshop-reading-meta">
                <span className="workshop-action-pill">
                  {ACTION_LABELS[activeOutputAction] || activeOutputAction}
                </span>
                <span className="workshop-preview-subtitle">
                  {selectedChapter
                    ? `Chapter ${selectedChapter.chapter_number}${selectedChapter.title ? ` — ${selectedChapter.title}` : ''}`
                    : 'Latest Rolling Story State'}
                </span>
              </div>

              <div className="form-field">
                <label htmlFor="workshop-note-title-input" className="form-label">
                  Note Title
                </label>
                <input
                  id="workshop-note-title-input"
                  type="text"
                  className="form-input workshop-input workshop-reading-title-input"
                  value={noteTitle}
                  onChange={(e) => {
                    setNoteTitle(e.target.value);
                    setSavedSuccess(false);
                  }}
                />
              </div>

              {error && (
                <div className="workshop-error-banner" role="alert">
                  {error}
                </div>
              )}

              <article className="workshop-reading-article">
                <MarkdownContent
                  content={previewResult.outputMarkdown}
                  className="workshop-reading-markdown"
                />
              </article>
            </div>
          ) : (
            <div className={`workshop-setup-container ${isExpanded ? 'is-expanded' : ''}`}>
              {/* Persona Tabs */}
              <div className="workshop-section">
                <span className="workshop-section-label">Select Persona</span>
                <div className="workshop-persona-tabs" role="tablist" aria-label="AI Architect Persona">
                  <button
                    type="button"
                    id="persona-tab-olivia"
                    role="tab"
                    aria-selected={persona === 'olivia'}
                    className={`workshop-persona-tab ${persona === 'olivia' ? 'active olivia' : ''}`}
                    onClick={() => {
                      setPersona('olivia');
                      setError('');
                    }}
                  >
                    <Wand2 size={18} aria-hidden="true" />
                    <div>
                      <strong>Olivia</strong>
                      <span>Novel Architect</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    id="persona-tab-chuck"
                    role="tab"
                    aria-selected={persona === 'chuck'}
                    className={`workshop-persona-tab ${persona === 'chuck' ? 'active chuck' : ''}`}
                    onClick={() => {
                      setPersona('chuck');
                      setError('');
                    }}
                  >
                    <Swords size={18} aria-hidden="true" />
                    <div>
                      <strong>Chuck</strong>
                      <span>Fight Architect</span>
                    </div>
                  </button>
                </div>
              </div>

              <form onSubmit={handleGenerateClick} className="workshop-form">
                {/* Chapter Context */}
                <div className="form-field">
                  <label htmlFor="workshop-chapter-select" className="form-label">
                    Consistency &amp; Chapter Context
                  </label>
                  <select
                    id="workshop-chapter-select"
                    className="form-select workshop-input"
                    value={selectedChapterId}
                    onChange={(e) => setSelectedChapterId(e.target.value)}
                  >
                    <option value="">Latest Rolling Story State</option>
                    {chapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        Chapter {ch.chapter_number}
                        {ch.title ? ` — ${ch.title}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Workflow Mode Selector */}
                <div className="form-field">
                  <span className="form-label">Workflow Mode</span>
                  <div className="workshop-workflow-grid" role="radiogroup" aria-label="Workflow Mode">
                    {WORKFLOW_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        id={`workflow-mode-${option.id}`}
                        role="radio"
                        aria-checked={actionType === option.id}
                        className={`workshop-workflow-btn ${actionType === option.id ? 'active' : ''}`}
                        onClick={() => setActionType(option.id)}
                      >
                        <strong>{option.label}</strong>
                        <span>{option.description}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chuck Combatant Selectors */}
                {persona === 'chuck' && (
                  <div className="workshop-chuck-panel">
                    <div className="workshop-chuck-heading">
                      <Swords size={16} aria-hidden="true" />
                      <span>Combatants from Lore Bible</span>
                    </div>

                    <div className="form-field">
                      <label htmlFor="chuck-winner-select" className="form-label">
                        Character 1 (Expected Winner)
                      </label>
                      <select
                        id="chuck-winner-select"
                        className="form-select workshop-input"
                        value={winnerCharacterId}
                        onChange={(e) => setWinnerCharacterId(e.target.value)}
                      >
                        <option value="">-- Choose or specify in prompt --</option>
                        {characters.map((char) => (
                          <option key={char.id} value={char.id}>
                            {char.canonical_name || char.name}
                          </option>
                        ))}
                      </select>
                      {selectedWinner?.current_description && (
                        <p className="workshop-character-hint">
                          {selectedWinner.current_description}
                        </p>
                      )}
                    </div>

                    <div className="form-field">
                      <label htmlFor="chuck-opponent-select" className="form-label">
                        Character 2 (Opponent)
                      </label>
                      <select
                        id="chuck-opponent-select"
                        className="form-select workshop-input"
                        value={opponentCharacterId}
                        onChange={(e) => setOpponentCharacterId(e.target.value)}
                      >
                        <option value="">-- Choose or specify in prompt --</option>
                        {characters.map((char) => (
                          <option key={char.id} value={char.id}>
                            {char.canonical_name || char.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-field">
                      <label htmlFor="chuck-opponent-powers" className="form-label">
                        Opponent Lore Traits &amp; Custom Powers (Chuck pads to 6 if fewer)
                      </label>
                      <textarea
                        id="chuck-opponent-powers"
                        className="form-textarea workshop-textarea"
                        rows={4}
                        value={opponentCustomPowers}
                        onChange={(e) => setOpponentCustomPowers(e.target.value)}
                        placeholder="Documented traits from the lore bible appear here automatically. Add or adjust custom powers/weapons..."
                      />
                    </div>
                  </div>
                )}

                {/* Draft Input (for Draft Intake / Heavy Editing) */}
                {(actionType === 'draft_intake' || actionType === 'heavy_editing') && (
                  <div className="form-field">
                    <label htmlFor="workshop-draft-textarea" className="form-label">
                      {actionType === 'draft_intake'
                        ? 'Paste Draft Excerpt for Structural Intake'
                        : 'Paste Scene / Combat Section for Heavy Editing'}
                    </label>
                    <textarea
                      id="workshop-draft-textarea"
                      className="form-textarea workshop-textarea"
                      rows={6}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder="Paste your existing draft or fight scene here..."
                    />
                  </div>
                )}

                {/* User Prompt */}
                <div className="form-field">
                  <label htmlFor="workshop-prompt-textarea" className="form-label">
                    {persona === 'chuck'
                      ? 'Fight Setting, Stakes & Prompt'
                      : 'Scene Goal, Characters & Prompt'}
                  </label>
                  <textarea
                    id="workshop-prompt-textarea"
                    className="form-textarea workshop-textarea"
                    rows={4}
                    value={userPrompt}
                    onChange={(e) => setUserPrompt(e.target.value)}
                    placeholder={
                      persona === 'chuck'
                        ? 'Describe the arena, stakes, and how the confrontation begins...'
                        : 'Describe what must change in this scene, who is present, and the tension...'
                    }
                  />
                </div>

                {error && (
                  <div className="workshop-error-banner" role="alert">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  id="generate-workshop-btn"
                  className="btn btn-primary workshop-submit-btn"
                  disabled={generating}
                >
                  {generating ? (
                    <>
                      <Loader2 size={18} className="spin" />
                      {persona === 'chuck' ? 'Choreographing Fight...' : 'Architecting Scene...'}
                    </>
                  ) : (
                    <>
                      {persona === 'chuck' ? <Swords size={18} /> : <Wand2 size={18} />}
                      {persona === 'chuck' ? 'Ask Chuck to Choreograph' : 'Ask Olivia to Architect'}
                    </>
                  )}
                </button>
              </form>

              {/* Docked Preview & Save Result */}
              {previewResult?.outputMarkdown && (
                <div className="workshop-preview-card" aria-live="polite">
                  <div className="workshop-preview-header">
                    <span className={`workshop-persona-pill ${previewResult.persona}`}>
                      {previewResult.persona === 'chuck'
                        ? 'Chuck (Fight Architect)'
                        : 'Olivia (Novel Architect)'}
                    </span>
                    <button
                      type="button"
                      id="docked-expand-preview-btn"
                      className="btn btn-secondary workshop-footer-btn"
                      onClick={() => setIsExpanded(true)}
                    >
                      <Maximize2 size={16} aria-hidden="true" />
                      <span>Expand Full Screen</span>
                    </button>
                  </div>

                  <div className="form-field">
                    <label htmlFor="workshop-note-title-input" className="form-label">
                      Note Title
                    </label>
                    <input
                      id="workshop-note-title-input"
                      type="text"
                      className="form-input workshop-input"
                      value={noteTitle}
                      onChange={(e) => {
                        setNoteTitle(e.target.value);
                        setSavedSuccess(false);
                      }}
                    />
                  </div>

                  <div className="workshop-preview-markdown">
                    <MarkdownContent content={previewResult.outputMarkdown} />
                  </div>

                  <div className="workshop-preview-actions">
                    <button
                      type="button"
                      id="docked-open-docs-btn"
                      className={`btn workshop-docs-btn ${docsDoneLabel ? 'is-done' : ''}`}
                      onClick={handleOpenInGoogleDocs}
                      disabled={docsOpening}
                    >
                      {docsOpening ? (
                        <>
                          <Loader2 size={18} className="spin" aria-hidden="true" />
                          <span>Opening in Docs...</span>
                        </>
                      ) : docsDoneLabel ? (
                        <>
                          <Check size={18} aria-hidden="true" />
                          <span>{docsDoneLabel}</span>
                        </>
                      ) : (
                        <>
                          <FileText size={18} aria-hidden="true" />
                          <span>Open in Google Docs</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      id="docked-copy-markdown-btn"
                      className="btn btn-secondary workshop-footer-btn"
                      onClick={handleCopyMarkdown}
                    >
                      {copied ? <Check size={18} /> : <Copy size={18} />}
                      <span>{copied ? 'Copied Markdown' : 'Copy Markdown'}</span>
                    </button>

                    <button
                      type="button"
                      id="save-to-workshop-notes-btn"
                      className="btn btn-primary workshop-action-btn"
                      style={{ flex: 1 }}
                      onClick={handleSaveClick}
                      disabled={saving}
                    >
                      {saving ? (
                        <>
                          <Loader2 size={18} className="spin" />
                          Saving Note...
                        </>
                      ) : savedSuccess ? (
                        <>
                          <Check size={18} />
                          Saved to Workshop Notes
                        </>
                      ) : (
                        <>
                          <BookmarkPlus size={18} />
                          Save to Workshop Notes
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {showReadingMode && (
          <footer className="workshop-drawer-footer" aria-label="Reading View Actions">
            <div className="workshop-footer-meta">
              <span className={`workshop-persona-pill ${activeOutputPersona}`}>
                {activeOutputPersona === 'chuck' ? (
                  <Swords size={14} aria-hidden="true" />
                ) : (
                  <Wand2 size={14} aria-hidden="true" />
                )}
                {activeOutputPersona === 'chuck'
                  ? 'Chuck (Fight Architect)'
                  : 'Olivia (Novel Architect)'}
              </span>
              <span className="workshop-preview-subtitle">
                {ACTION_LABELS[activeOutputAction] || activeOutputAction}
              </span>
            </div>

            <div className="workshop-footer-actions">
              <button
                type="button"
                id="fullscreen-open-docs-btn"
                className={`btn workshop-docs-btn ${docsDoneLabel ? 'is-done' : ''}`}
                onClick={handleOpenInGoogleDocs}
                disabled={docsOpening}
              >
                {docsOpening ? (
                  <>
                    <Loader2 size={18} className="spin" aria-hidden="true" />
                    <span>Opening in Docs...</span>
                  </>
                ) : docsDoneLabel ? (
                  <>
                    <Check size={18} aria-hidden="true" />
                    <span>{docsDoneLabel}</span>
                  </>
                ) : (
                  <>
                    <FileText size={18} aria-hidden="true" />
                    <span>Open in Google Docs</span>
                  </>
                )}
              </button>

              <button
                type="button"
                id="fullscreen-copy-markdown-btn"
                className="btn btn-secondary workshop-footer-btn"
                onClick={handleCopyMarkdown}
              >
                {copied ? <Check size={18} /> : <Copy size={18} />}
                <span>{copied ? 'Copied Markdown' : 'Copy Markdown'}</span>
              </button>

              <button
                type="button"
                id="fullscreen-save-to-workshop-notes-btn"
                className="btn btn-primary workshop-action-btn"
                onClick={handleSaveClick}
                disabled={saving}
              >
                {saving ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    <span>Saving Note...</span>
                  </>
                ) : savedSuccess ? (
                  <>
                    <Check size={18} />
                    <span>Saved to Workshop Notes</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus size={18} />
                    <span>Save to Workshop Notes</span>
                  </>
                )}
              </button>

              <button
                type="button"
                id="fullscreen-dock-to-sidebar-btn"
                className="btn btn-secondary workshop-footer-btn"
                onClick={() => setIsExpanded(false)}
              >
                <Minimize2 size={18} aria-hidden="true" />
                <span>Dock to Sidebar</span>
              </button>
            </div>
          </footer>
        )}
      </aside>
    </>
  );
}
