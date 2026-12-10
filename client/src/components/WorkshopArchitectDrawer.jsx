import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronRight,
  Loader2,
  Sparkles,
  Swords,
  Wand2,
  X,
} from 'lucide-react';
import MarkdownContent from './MarkdownContent';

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
}) {
  const [persona, setPersona] = useState('olivia');
  const [actionType, setActionType] = useState('outline');
  const [selectedChapterId, setSelectedChapterId] = useState(activeChapterId || '');
  const [userPrompt, setUserPrompt] = useState('');
  const [draftText, setDraftText] = useState('');
  const [winnerCharacterId, setWinnerCharacterId] = useState('');
  const [opponentCharacterId, setOpponentCharacterId] = useState('');
  const [opponentCustomPowers, setOpponentCustomPowers] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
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

  const selectedOpponent = useMemo(
    () => characters.find((c) => c.id === opponentCharacterId) || null,
    [characters, opponentCharacterId]
  );

  const selectedWinner = useMemo(
    () => characters.find((c) => c.id === winnerCharacterId) || null,
    [characters, winnerCharacterId]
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
        className={`workshop-drawer ${isOpen ? 'open' : ''}`}
        aria-label="AI Story & Fight Architect Panel"
        aria-hidden={!isOpen}
      >
        <div className="workshop-drawer-header">
          <div className="workshop-drawer-title-wrap">
            <span className="workshop-drawer-badge">Workshop Mode</span>
            <h2 className="workshop-drawer-title">AI Architect</h2>
          </div>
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

        <div className="workshop-drawer-body">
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
                Consistency & Chapter Context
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
                    Opponent Lore Traits & Custom Powers (Chuck pads to 6 if fewer)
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

            {/* Draft Input (for Draft Intake / Heavy Editing or optional reference) */}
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

          {/* Preview & Save Result */}
          {previewResult?.outputMarkdown && (
            <div className="workshop-preview-card" aria-live="polite">
              <div className="workshop-preview-header">
                <span className={`workshop-persona-pill ${previewResult.persona}`}>
                  {previewResult.persona === 'chuck' ? 'Chuck (Fight Architect)' : 'Olivia (Novel Architect)'}
                </span>
                <span className="workshop-preview-subtitle">Preview</span>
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

              <button
                type="button"
                id="save-to-workshop-notes-btn"
                className="btn btn-primary workshop-save-btn"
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
          )}
        </div>
      </aside>
    </>
  );
}
