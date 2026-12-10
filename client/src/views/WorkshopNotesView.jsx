import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  FileText,
  GitBranch,
  Loader2,
  Save,
  Sparkles,
  Swords,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import MarkdownContent from '../components/MarkdownContent';
import { openNoteInGoogleDocs } from '../utils/openInGoogleDocs.ts';

const ACTION_LABELS = {
  outline: 'Outline / Choreograph',
  draft_intake: 'Draft Intake',
  heavy_editing: 'Heavy Editing',
  what_if_branch: 'What-If Premise',
};

export default function WorkshopNotesView({
  book,
  chapters = [],
  notes = [],
  googleDocsConfigured = false,
  onOpenGoogleDocsConfig,
  onUpdateNote,
  onDeleteNote,
  onOpenDrawer,
}) {
  const [personaFilter, setPersonaFilter] = useState('all');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMarkdown, setEditMarkdown] = useState('');
  const [savingId, setSavingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [docsLoadingId, setDocsLoadingId] = useState(null);
  const [docsStatusById, setDocsStatusById] = useState({});
  const [toastMessage, setToastMessage] = useState('');
  const [actionError, setActionError] = useState('');

  const chapterMap = useMemo(() => {
    const map = new Map();
    for (const ch of chapters) {
      map.set(ch.id, ch);
    }
    return map;
  }, [chapters]);

  const filteredNotes = useMemo(() => {
    return (notes || []).filter((note) => {
      if (personaFilter === 'all') return true;
      return note.persona === personaFilter;
    });
  }, [notes, personaFilter]);

  const groupedNotes = useMemo(() => {
    const groups = [];
    const generalNotes = [];
    const byChapterId = new Map();

    for (const note of filteredNotes) {
      if (note.chapter_id && chapterMap.has(note.chapter_id)) {
        if (!byChapterId.has(note.chapter_id)) {
          byChapterId.set(note.chapter_id, []);
        }
        byChapterId.get(note.chapter_id).push(note);
      } else {
        generalNotes.push(note);
      }
    }

    if (generalNotes.length > 0) {
      groups.push({
        key: 'general',
        heading: book?.fork_chapter_number
          ? `What-If Divergence & Book-Wide Notes (Ch. ${book.fork_chapter_number}+)`
          : 'General & Unassigned Workshop Notes',
        notes: generalNotes,
      });
    }

    const sortedChapters = [...chapters].sort((a, b) => a.chapter_number - b.chapter_number);
    for (const ch of sortedChapters) {
      const chNotes = byChapterId.get(ch.id);
      if (chNotes && chNotes.length > 0) {
        groups.push({
          key: ch.id,
          heading: `Chapter ${ch.chapter_number}${ch.title ? `: ${ch.title}` : ''}`,
          notes: chNotes,
        });
      }
    }

    return groups;
  }, [filteredNotes, chapters, chapterMap, book?.fork_chapter_number]);

  const startEdit = (note) => {
    setActionError('');
    setEditingNoteId(note.id);
    setEditTitle(note.title || '');
    setEditMarkdown(note.output_markdown || '');
  };

  const cancelEdit = () => {
    setEditingNoteId(null);
    setEditTitle('');
    setEditMarkdown('');
  };

  const handleSaveEdit = async (note) => {
    if (!editTitle.trim() || !editMarkdown.trim()) {
      setActionError('Both title and note content are required.');
      return;
    }
    setActionError('');
    setSavingId(note.id);
    try {
      await onUpdateNote({
        noteId: note.id,
        title: editTitle.trim(),
        outputMarkdown: editMarkdown.trim(),
        chapterId: note.chapter_id || null,
      });
      setEditingNoteId(null);
    } catch (err) {
      setActionError(err.message || 'Failed to update workshop note.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (noteId) => {
    setActionError('');
    setDeletingId(noteId);
    try {
      await onDeleteNote(noteId);
    } catch (err) {
      setActionError(err.message || 'Failed to delete workshop note.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopy = async (note) => {
    const text = `# ${note.title}\n\n${note.output_markdown || ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(note.id);
      setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 2000);
    } catch {
      setActionError('Clipboard copy failed in this browser.');
    }
  };

  const handleOpenInGoogleDocs = async (note) => {
    if (docsLoadingId === note.id) return;
    setActionError('');
    setDocsLoadingId(note.id);

    const chapter = note.chapter_id ? chapterMap.get(note.chapter_id) : null;
    const chapterLabel = chapter
      ? `Chapter ${chapter.chapter_number}${chapter.title ? `: ${chapter.title}` : ''}`
      : book?.fork_chapter_number
        ? `What-If Branch (Ch. ${book.fork_chapter_number}+)`
        : 'Book Workshop';

    try {
      const result = await openNoteInGoogleDocs({
        bookTitle: book?.title || 'Story Architect',
        chapterLabel,
        persona: note.persona,
        noteTitle: note.title || 'Workshop Note',
        markdownContent: note.output_markdown || '',
      });
      setDocsStatusById((prev) => ({ ...prev, [note.id]: result.buttonLabel }));
      setTimeout(() => {
        setDocsStatusById((prev) => {
          if (prev[note.id] !== result.buttonLabel) return prev;
          const next = { ...prev };
          delete next[note.id];
          return next;
        });
      }, 4500);

      if (result.toastMessage) {
        setToastMessage(result.toastMessage);
        setTimeout(() => {
          setToastMessage((prev) => (prev === result.toastMessage ? '' : prev));
        }, 9000);
      }
    } catch (err) {
      setActionError(err.message || 'Could not open note in Google Docs.');
    } finally {
      setDocsLoadingId((prev) => (prev === note.id ? null : prev));
    }
  };

  return (
    <section className="workshop-notes-view" aria-label="Workshop Notes and Drafts">
      <header className="page-header workshop-notes-header">
        <div>
          <h1 className="page-title">Workshop Notes &amp; Drafts</h1>
          <p className="page-subtitle">
            Private story scaffolding from Olivia (Novel Architect) and Chuck (Fight Architect), kept separate from canonical chapter analysis.
          </p>
        </div>

        <div className="workshop-notes-toolbar">
          <div className="workshop-filter-group" role="group" aria-label="Filter notes by persona">
            {[
              { id: 'all', label: `All (${notes.length})` },
              {
                id: 'olivia',
                label: `Olivia (${notes.filter((n) => n.persona === 'olivia').length})`,
              },
              {
                id: 'chuck',
                label: `Chuck (${notes.filter((n) => n.persona === 'chuck').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                id={`filter-notes-${tab.id}`}
                className={`workshop-filter-btn ${personaFilter === tab.id ? 'active' : ''}`}
                onClick={() => setPersonaFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {onOpenGoogleDocsConfig && (
            <button
              type="button"
              id="notes-google-docs-config-btn"
              className="btn btn-secondary workshop-action-btn"
              onClick={onOpenGoogleDocsConfig}
              title={
                googleDocsConfigured
                  ? 'Google OAuth Client ID configured for 1-click Google Docs creation'
                  : 'Connect a Google OAuth Client ID to create pre-filled Google Docs automatically'
              }
            >
              <FileText size={18} aria-hidden="true" />
              <span>{googleDocsConfigured ? 'Docs Auto-Fill On' : 'Docs Auto-Fill Setup'}</span>
            </button>
          )}

          {onOpenDrawer && (
            <button
              type="button"
              id="notes-open-architect-btn"
              className="btn btn-primary workshop-action-btn"
              onClick={onOpenDrawer}
            >
              <Sparkles size={18} />
              Open AI Architect
            </button>
          )}
        </div>
      </header>

      {toastMessage && (
        <div className="workshop-toast-banner" role="status" aria-live="polite">
          <div className="workshop-toast-content">
            <FileText size={20} aria-hidden="true" />
            <span>{toastMessage}</span>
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
              onClick={() => setToastMessage('')}
              aria-label="Dismiss notification"
            >
              <X size={18} aria-hidden="true" />
              <span>Dismiss</span>
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="workshop-error-banner" role="alert">
          {actionError}
        </div>
      )}

      {groupedNotes.length === 0 ? (
        <div className="workshop-empty-state">
          <Sparkles size={32} aria-hidden="true" />
          <h2>No workshop notes yet</h2>
          <p>
            {personaFilter === 'all'
              ? 'Switch the book to Workshop mode and open the AI Architect drawer to generate scene outlines with Olivia or fight choreography with Chuck.'
              : `No saved notes from ${personaFilter === 'chuck' ? 'Chuck' : 'Olivia'} match this filter.`}
          </p>
          {onOpenDrawer && (
            <button
              type="button"
              className="btn btn-primary workshop-action-btn"
              onClick={onOpenDrawer}
            >
              <Sparkles size={18} />
              Launch AI Architect
            </button>
          )}
        </div>
      ) : (
        <div className="workshop-notes-groups">
          {groupedNotes.map((group) => (
            <div key={group.key} className="workshop-note-group">
              <h2 className="workshop-group-heading">{group.heading}</h2>
              <div className="workshop-note-cards">
                {group.notes.map((note) => {
                  const isEditing = editingNoteId === note.id;
                  const isChuck = note.persona === 'chuck';
                  const isWhatIf = note.action_type === 'what_if_branch';
                  const isDocsOpening = docsLoadingId === note.id;
                  const docsDoneLabel = docsStatusById[note.id];

                  return (
                    <article key={note.id} className="workshop-note-card">
                      <div className="workshop-note-card-header">
                        <div className="workshop-note-badges">
                          <span className={`workshop-persona-pill ${isChuck ? 'chuck' : 'olivia'}`}>
                            {isChuck ? <Swords size={14} /> : <Wand2 size={14} />}
                            {isChuck ? 'Chuck · Fight Architect' : 'Olivia · Novel Architect'}
                          </span>
                          <span className={`workshop-action-pill ${isWhatIf ? 'what-if' : ''}`}>
                            {isWhatIf && <GitBranch size={13} />}
                            {ACTION_LABELS[note.action_type] || note.action_type}
                          </span>
                        </div>

                        <div className="workshop-note-card-actions">
                          <button
                            type="button"
                            className={`btn workshop-docs-btn ${docsDoneLabel ? 'is-done' : ''}`}
                            onClick={() => handleOpenInGoogleDocs(note)}
                            disabled={isDocsOpening}
                            aria-label={`Open ${note.title} in Google Docs`}
                          >
                            {isDocsOpening ? (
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
                            className="btn btn-secondary workshop-card-btn"
                            onClick={() => handleCopy(note)}
                            aria-label={`Copy ${note.title} to clipboard`}
                          >
                            {copiedId === note.id ? <Check size={16} /> : <Copy size={16} />}
                            <span>{copiedId === note.id ? 'Copied' : 'Copy'}</span>
                          </button>

                          {!isEditing && (
                            <button
                              type="button"
                              className="btn btn-secondary workshop-card-btn"
                              onClick={() => startEdit(note)}
                              aria-label={`Edit ${note.title}`}
                            >
                              <Edit3 size={16} />
                              <span>Edit</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-secondary workshop-card-btn workshop-delete-btn"
                            onClick={() => handleDelete(note.id)}
                            disabled={deletingId === note.id}
                            aria-label={`Delete ${note.title}`}
                          >
                            <Trash2 size={16} />
                            <span>{deletingId === note.id ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="workshop-note-editor">
                          <div className="form-field">
                            <label htmlFor={`edit-title-${note.id}`} className="form-label">
                              Title
                            </label>
                            <input
                              id={`edit-title-${note.id}`}
                              type="text"
                              className="form-input workshop-input"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                            />
                          </div>
                          <div className="form-field">
                            <label htmlFor={`edit-md-${note.id}`} className="form-label">
                              Markdown Content
                            </label>
                            <textarea
                              id={`edit-md-${note.id}`}
                              className="form-textarea workshop-textarea"
                              rows={10}
                              value={editMarkdown}
                              onChange={(e) => setEditMarkdown(e.target.value)}
                            />
                          </div>
                          <div className="workshop-editor-actions">
                            <button
                              type="button"
                              className="btn btn-secondary workshop-action-btn"
                              onClick={cancelEdit}
                              disabled={savingId === note.id}
                            >
                              <X size={16} />
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary workshop-action-btn"
                              onClick={() => handleSaveEdit(note)}
                              disabled={savingId === note.id}
                            >
                              <Save size={16} />
                              {savingId === note.id ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h3 className="workshop-note-title">{note.title}</h3>
                          <div className="workshop-note-body">
                            <MarkdownContent content={note.output_markdown} />
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
