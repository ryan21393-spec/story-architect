import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Flame,
  GitBranch,
  Grid3X3,
  Info,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  StopCircle,
  Trophy,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { VisualCard } from '../components/VisualCard.jsx';
import { AdditionalNamesSection } from '../components/AdditionalNamesSection.jsx';
import { AnalysisRunnerBar } from '../components/AnalysisRunnerBar.jsx';
import { MiniPlotGridModal } from '../components/MiniPlotGridModal.jsx';
import {
  getChapterDisplayInfo,
  isEpilogueTitle,
  isPrologueTitle,
} from '../utils/chapterSplitter.js';
import { buildChapterAdditionalNames } from '../utils/additionalNames.js';
import { resolveTraitEntries } from '../utils/characterTraits.js';
import {
  getAchievementClassModifier,
  isDungeonCrawlerCarlBook,
} from '../utils/bookFeatures.js';

function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function ChapterView({
  book,
  chapters,
  chapter,
  entities,
  plotGridCells = [],
  onSelectChapter,
  onOpenAddChapter,
  onRenameChapter,
  onJumpToPlotGrid,
  onScanPlotCell,
  onOpenForkModal,
  isAnalyzingSequential,
  analyzingChapterNumber,
  analysisError,
  onStartSequentialAnalysis,
  onStopSequentialAnalysis,
  onReanalyzeAll,
  onAnalyzeSingleChapter,
  aiGenUnlocked = false,
  busyImageIds,
  uploadingImageIds,
  lockingImageIds,
  onGenerateImage,
  onUploadImage,
  onToggleImageLock,
  onPromptCopied,
  onGenerateAllForChapter,
  onCancelBatchImageGeneration,
  batchImageProgress,
}) {
  const [showRawText, setShowRawText] = useState(false);
  const [showMiniPlotGrid, setShowMiniPlotGrid] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  useEffect(() => {
    setEditingTitle(false);
    setShowMiniPlotGrid(false);
    setTitleDraft(chapter?.title || '');
  }, [chapter?.id, chapter?.title]);

  const entityMap = useMemo(() => {
    const map = new Map();
    for (const ent of entities || []) {
      map.set(`${ent.entity_type}::${normalizeKey(ent.name)}`, ent);
    }
    return map;
  }, [entities]);

  const analysis = chapter?.analysis_json || null;
  const settingEntity = useMemo(() => {
    if (!chapter) return null;
    const isPrologue = isPrologueTitle(chapter.title);
    const isEpilogue = isEpilogueTitle(chapter.title);
    return (
      (entities || []).find(
        (e) =>
          e.entity_type === 'setting' &&
          Number(e.metadata_json?.chapterNumber ?? e.first_chapter_number) ===
            Number(chapter.chapter_number)
      ) ||
      entityMap.get(`setting::${normalizeKey(`Chapter ${chapter.chapter_number} Setting`)}`) ||
      (isPrologue
        ? entityMap.get(`setting::${normalizeKey('Prologue Setting')}`)
        : null) ||
      (isEpilogue
        ? entityMap.get(`setting::${normalizeKey('Epilogue Setting')}`)
        : null) ||
      null
    );
  }, [chapter, entities, entityMap]);

  const plotSceneEntity = useMemo(() => {
    if (!chapter) return null;
    const isPrologue = isPrologueTitle(chapter.title);
    const isEpilogue = isEpilogueTitle(chapter.title);
    return (
      (entities || []).find(
        (e) =>
          e.entity_type === 'plot_scene' &&
          Number(e.metadata_json?.chapterNumber ?? e.first_chapter_number) ===
            Number(chapter.chapter_number)
      ) ||
      entityMap.get(`plot_scene::${normalizeKey(`Chapter ${chapter.chapter_number} Plot Scene`)}`) ||
      (isPrologue
        ? entityMap.get(`plot_scene::${normalizeKey('Prologue Plot Scene')}`)
        : null) ||
      (isEpilogue
        ? entityMap.get(`plot_scene::${normalizeKey('Epilogue Plot Scene')}`)
        : null) ||
      null
    );
  }, [chapter, entities, entityMap]);

  const variantsByParent = useMemo(() => {
    const map = new Map();
    for (const ent of entities || []) {
      if (ent.entity_type !== 'character_variant') continue;
      const parentKey = normalizeKey(ent.metadata_json?.parentCharacterName || '');
      if (!parentKey) continue;
      const list = map.get(parentKey) || [];
      list.push(ent);
      map.set(parentKey, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Number(a.first_chapter_number) - Number(b.first_chapter_number));
    }
    return map;
  }, [entities]);

  const resolveCharacterCardEntity = (canonicalName, chapterNum) => {
    const charKey = normalizeKey(canonicalName);
    const base = entityMap.get(`character::${charKey}`) || null;
    const variants = (variantsByParent.get(charKey) || []).filter(
      (v) => Number(v.first_chapter_number) <= Number(chapterNum)
    );
    const activeVariant = variants.length > 0 ? variants[variants.length - 1] : null;
    return {
      baseEntity: base,
      activeEntity: activeVariant || base,
      activeVariant,
    };
  };

  const isDccBook = isDungeonCrawlerCarlBook(book);

  // Gather all entities associated with this chapter for "Generate All Images for Chapter"
  const chapterVisualEntities = useMemo(() => {
    if (!chapter || !analysis) return [];
    const list = [];
    if (settingEntity) list.push(settingEntity);
    if (plotSceneEntity) list.push(plotSceneEntity);
    for (const ch of analysis.characters || []) {
      const { activeEntity } = resolveCharacterCardEntity(
        ch.canonicalName,
        chapter.chapter_number
      );
      if (activeEntity) list.push(activeEntity);
    }
    for (const loc of analysis.importantLocations || []) {
      const ent = entityMap.get(`location::${normalizeKey(loc.name)}`);
      if (ent) list.push(ent);
    }
    for (const item of analysis.importantItems || []) {
      const ent = entityMap.get(`item::${normalizeKey(item.name)}`);
      if (ent) list.push(ent);
    }
    if (isDccBook) {
      const seenAchIds = new Set();
      for (const ach of analysis.achievements || []) {
        const ent = entityMap.get(`achievement::${normalizeKey(ach.name)}`);
        if (ent && !seenAchIds.has(ent.id)) {
          seenAchIds.add(ent.id);
          list.push(ent);
        }
      }
    }
    return list;
  }, [chapter, analysis, settingEntity, plotSceneEntity, entityMap, variantsByParent, isDccBook]);

  if (!chapter) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">
          <BookOpen size={26} />
        </div>
        <h2>No chapter selected</h2>
        <p>Select a chapter from the sidebar or add a new chapter to begin.</p>
        {onOpenAddChapter && (
          <button type="button" className="btn btn-primary" onClick={onOpenAddChapter}>
            <Plus size={16} />
            Add Chapter
          </button>
        )}
      </div>
    );
  }

  const displayInfo = getChapterDisplayInfo(chapter, chapters);
  const unlockedChapterEntities = chapterVisualEntities.filter(
    (e) => !e.metadata_json?.imageLocked
  );
  const missingChapterImages = unlockedChapterEntities.filter((e) => !e.image_url);
  const isChapterBusy =
    chapter.status === 'analyzing' ||
    (isAnalyzingSequential && analyzingChapterNumber === chapter.chapter_number);

  const handleSaveTitle = async (nextTitle) => {
    const trimmed = String(nextTitle ?? titleDraft).trim();
    if (!trimmed || trimmed === chapter.title) {
      setEditingTitle(false);
      return;
    }
    setSavingTitle(true);
    try {
      await onRenameChapter(chapter.id, trimmed);
      setEditingTitle(false);
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <section>
      <AnalysisRunnerBar
        chapters={chapters}
        isRunning={isAnalyzingSequential}
        currentChapterNumber={analyzingChapterNumber}
        errorMessage={analysisError}
        onStartSequential={onStartSequentialAnalysis}
        onStopSequential={onStopSequentialAnalysis}
        onReanalyzeAll={onReanalyzeAll}
        onOpenAddChapter={onOpenAddChapter}
      />

      <header className="page-header">
        <div style={{ flex: '1 1 300px' }}>
          <div className="page-eyebrow">
            {book.title} &middot; {displayInfo.eyebrowLabel}
          </div>

          {editingTitle ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 4 }}>
              <input
                type="text"
                className="text-input"
                style={{ maxWidth: 340, fontFamily: 'var(--font-serif)', fontSize: '1.15rem' }}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveTitle();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                autoFocus
              />
              {!isPrologueTitle(titleDraft) && chapter.chapter_number === 1 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={savingTitle}
                  onClick={() => handleSaveTitle('Prologue')}
                >
                  Set as Prologue
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savingTitle}
                onClick={() => handleSaveTitle()}
              >
                {savingTitle ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                Save
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={savingTitle}
                onClick={() => setEditingTitle(false)}
                aria-label="Cancel rename"
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>{chapter.title}</h1>
              {onRenameChapter && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setTitleDraft(chapter.title);
                    setEditingTitle(true);
                  }}
                  title="Rename section (e.g., set as Prologue)"
                  aria-label="Rename chapter"
                >
                  <Pencil size={15} />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="page-actions">
          <select
            aria-label="Jump to chapter"
            className="select-input"
            style={{ width: 'auto', minWidth: 190 }}
            value={chapter.id}
            onChange={(e) => onSelectChapter(e.target.value)}
          >
            {chapters.map((ch) => {
              const info = getChapterDisplayInfo(ch, chapters);
              return (
                <option key={ch.id} value={ch.id}>
                  {info.dropdownLabel}
                </option>
              );
            })}
          </select>

          {onOpenAddChapter && (
            <button
              type="button"
              id="chapter-add-next-btn"
              className="btn btn-secondary btn-sm"
              onClick={onOpenAddChapter}
              disabled={isAnalyzingSequential}
            >
              <Plus size={14} />
              Add Chapter
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onAnalyzeSingleChapter(chapter)}
            disabled={isChapterBusy || isAnalyzingSequential}
          >
            {isChapterBusy ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            {analysis ? 'Re-analyze' : 'Analyze Section'}
          </button>

          {analysis && (
            <button
              type="button"
              id="chapter-mini-plot-grid-btn"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowMiniPlotGrid(true)}
              title="View a spoiler-free Mini Plot Grid of threads updated in this chapter (up to this chapter only)"
            >
              <Grid3X3 size={14} />
              Mini Plot Grid
            </button>
          )}

          {analysis && chapterVisualEntities.length > 0 && aiGenUnlocked && (
            <>
              <button
                type="button"
                id="generate-all-chapter-images-btn"
                className="btn btn-primary btn-sm"
                disabled={Boolean(batchImageProgress) || unlockedChapterEntities.length === 0}
                onClick={() => onGenerateAllForChapter(chapterVisualEntities)}
                title={
                  unlockedChapterEntities.length === 0
                    ? 'All images in this chapter are locked'
                    : 'Generates WebP artwork for unlocked cards in this chapter (locked images are preserved)'
                }
              >
                {batchImageProgress ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Wand2 size={14} />
                )}
                {batchImageProgress
                  ? `${batchImageProgress.completed} / ${batchImageProgress.total} updated…`
                  : unlockedChapterEntities.length === 0
                    ? 'All Images Locked'
                    : missingChapterImages.length > 0
                      ? `Generate All Images (${missingChapterImages.length})`
                      : 'Regenerate All Images'}
              </button>
              {batchImageProgress && onCancelBatchImageGeneration && (
                <button
                  type="button"
                  id="cancel-batch-image-gen-btn"
                  className="btn btn-danger btn-sm"
                  disabled={Boolean(batchImageProgress.cancelling)}
                  onClick={onCancelBatchImageGeneration}
                >
                  <StopCircle size={14} />
                  {batchImageProgress.cancelling ? 'Cancelling…' : 'Cancel'}
                </button>
              )}
            </>
          )}
          {book?.mode !== 'workshop' && onOpenForkModal && chapter && (
            <button
              type="button"
              id="branch-what-if-btn"
              className="branch-whatif-btn"
              onClick={() => onOpenForkModal(chapter)}
            >
              <GitBranch size={17} aria-hidden="true" />
              <span>Branch / What-If from Chapter {chapter.chapter_number}</span>
            </button>
          )}
        </div>
      </header>

      {book?.fork_chapter_number && chapter.chapter_number < book.fork_chapter_number && (
        <div className="canonical-baseline-banner" role="note">
          <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <strong>Canonical Baseline (Read-Only History):</strong> This chapter occurred before
            your What-If branch point at Chapter {book.fork_chapter_number}. Use the{' '}
            <strong>AI Architect</strong> panel or <strong>Workshop Notes</strong> tab to draft
            and choreograph divergent scenes from Chapter {book.fork_chapter_number} onward.
          </div>
        </div>
      )}

      {!analysis ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            {isChapterBusy ? <Loader2 size={26} className="spin" /> : <Sparkles size={26} />}
          </div>
          <h2>
            {isChapterBusy
              ? `Analyzing ${displayInfo.badgeLabel}…`
              : 'This section has not been analyzed yet'}
          </h2>
          <p>
            Run sequential analysis to extract setting, central conflict, characters with name
            etymology, locations, items, running themes, and Plot Grid updates while preserving
            story continuity.
          </p>
          {!isChapterBusy && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onAnalyzeSingleChapter(chapter)}
                disabled={isAnalyzingSequential}
              >
                <Sparkles size={15} />
                Analyze {displayInfo.badgeLabel}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowRawText((v) => !v)}
              >
                {showRawText ? 'Hide Raw Text' : 'View Raw Text'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 1 & 2. Setting & Plot Lead Visual Cards */}
          <div className="chapter-lead-grid">
            <VisualCard
              key={settingEntity?.id || `setting-${chapter.id}`}
              entity={settingEntity}
              title={displayInfo.isPrologue ? 'Prologue Summary & Setting' : 'Chapter Summary & Setting'}
              subtitle={analysis.summaryAndSetting?.timePeriod || 'Setting & Atmosphere'}
              entityType="setting"
              entityDescription={
                analysis.summaryAndSetting?.backdrop ||
                analysis.summaryAndSetting?.chapterSummary ||
                ''
              }
              visualPrompt={analysis.summaryAndSetting?.visualPrompt}
              aiGenUnlocked={aiGenUnlocked}
              generating={Boolean(settingEntity && busyImageIds.has(settingEntity.id))}
              uploading={Boolean(settingEntity && uploadingImageIds.has(settingEntity.id))}
              locking={Boolean(settingEntity && lockingImageIds?.has(settingEntity.id))}
              onGenerateImage={onGenerateImage}
              onUploadImage={onUploadImage}
              onToggleImageLock={onToggleImageLock}
              onPromptCopied={onPromptCopied}
            >
              <p className="visual-card-prose">{analysis.summaryAndSetting?.chapterSummary}</p>
              <div className="meta-kv-grid">
                <div>
                  <div className="meta-kv-label">Time</div>
                  <div className="meta-kv-value">{analysis.summaryAndSetting?.timePeriod || '—'}</div>
                </div>
                <div>
                  <div className="meta-kv-label">Atmosphere</div>
                  <div className="meta-kv-value">{analysis.summaryAndSetting?.atmosphere || '—'}</div>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div className="meta-kv-label">Backdrop</div>
                  <div className="meta-kv-value">{analysis.summaryAndSetting?.backdrop || '—'}</div>
                </div>
              </div>
            </VisualCard>

            <VisualCard
              key={plotSceneEntity?.id || `plot-${chapter.id}`}
              entity={plotSceneEntity}
              title="Plot & Central Conflict"
              subtitle="Key narrative beats & turning point"
              entityType="plot_scene"
              entityDescription={analysis.plotAndConflict?.centralConflict || ''}
              visualPrompt={analysis.plotAndConflict?.visualPrompt}
              aiGenUnlocked={aiGenUnlocked}
              generating={Boolean(plotSceneEntity && busyImageIds.has(plotSceneEntity.id))}
              uploading={Boolean(plotSceneEntity && uploadingImageIds.has(plotSceneEntity.id))}
              locking={Boolean(plotSceneEntity && lockingImageIds?.has(plotSceneEntity.id))}
              onGenerateImage={onGenerateImage}
              onUploadImage={onUploadImage}
              onToggleImageLock={onToggleImageLock}
              onPromptCopied={onPromptCopied}
            >
              {analysis.plotAndConflict?.centralConflict && (
                <div className="etymology-box">
                  <strong>Central Conflict:</strong> {analysis.plotAndConflict.centralConflict}
                </div>
              )}
              {analysis.plotAndConflict?.keyEvents?.length > 0 && (
                <ul className="events-list">
                  {analysis.plotAndConflict.keyEvents.map((ev, idx) => (
                    <li key={idx}>{ev}</li>
                  ))}
                </ul>
              )}
            </VisualCard>
          </div>

          {/* 3. Characters */}
          <div className="section-block">
            <div className="section-header">
              <h2 className="section-title">
                <Users size={20} style={{ color: 'var(--accent-primary)' }} />
                Characters ({analysis.characters?.length || 0})
              </h2>
            </div>

            {analysis.characters?.length > 0 ? (
              <div className="visual-cards-grid">
                {analysis.characters.map((ch) => {
                  const { baseEntity, activeEntity, activeVariant } = resolveCharacterCardEntity(
                    ch.canonicalName,
                    chapter.chapter_number
                  );
                  const isReused = Boolean(
                    activeEntity &&
                      activeEntity.first_chapter_number < chapter.chapter_number
                  );
                  const variantBadge = activeVariant
                    ? activeVariant.first_chapter_number === chapter.chapter_number
                      ? `Updated Look (Ch. ${activeVariant.first_chapter_number})`
                      : `Ch. ${activeVariant.first_chapter_number}+ Look`
                    : '';

                  // Combine chapter's additionalNames with prior-chapter names (<= current chapter),
                  // order titles chronologically, and tag each title as Former or Current.
                  const knownNamesUpToHere = buildChapterAdditionalNames({
                    baseAdditionalNames: Array.isArray(baseEntity?.metadata_json?.additionalNames)
                      ? baseEntity.metadata_json.additionalNames
                      : [],
                    chapterAdditionalNames: Array.isArray(ch.additionalNames)
                      ? ch.additionalNames
                      : [],
                    viewChapterNumber: chapter.chapter_number,
                  });

                  const debutCh = baseEntity
                    ? chapters.find((c) => c.chapter_number === baseEntity.first_chapter_number)
                    : null;
                  const debutLabel = debutCh
                    ? getChapterDisplayInfo(debutCh, chapters).badgeLabel
                    : baseEntity
                      ? `Ch. ${baseEntity.first_chapter_number}`
                      : undefined;

                  const traitEntries = resolveTraitEntries({
                    traits: ch.traitsAndCharacteristics,
                    traitDetails: ch.traitDetails,
                    entity: baseEntity,
                    canonicalName: ch.canonicalName,
                    chapters,
                    maxChapterNumber: chapter.chapter_number,
                  });

                  const charDescription = [
                    ch.chapterSynopsis,
                    Array.isArray(ch.traitsAndCharacteristics) && ch.traitsAndCharacteristics.length > 0
                      ? `Traits: ${ch.traitsAndCharacteristics.join(', ')}.`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <VisualCard
                      key={activeEntity?.id || `${chapter.id}-${ch.canonicalName}`}
                      entity={activeEntity}
                      title={ch.canonicalName}
                      subtitle={
                        debutLabel ? `First appeared in ${debutLabel}` : undefined
                      }
                      entityType={activeEntity?.entity_type || 'character'}
                      entityDescription={charDescription}
                      isNew={Boolean(ch.isNew)}
                      isReusedPortrait={isReused}
                      variantBadge={variantBadge}
                      visualPrompt={activeEntity?.visual_prompt || ch.visualPrompt}
                      aiGenUnlocked={aiGenUnlocked}
                      generating={Boolean(activeEntity && busyImageIds.has(activeEntity.id))}
                      uploading={Boolean(
                        activeEntity && uploadingImageIds.has(activeEntity.id)
                      )}
                      locking={Boolean(activeEntity && lockingImageIds?.has(activeEntity.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
                      onToggleImageLock={onToggleImageLock}
                      onPromptCopied={onPromptCopied}
                    >
                      {activeVariant?.metadata_json?.transformationReason &&
                        activeVariant.first_chapter_number === chapter.chapter_number && (
                          <div className="banner banner-info" style={{ marginBottom: 0, padding: '8px 10px', fontSize: '0.82rem' }}>
                            <div>
                              <strong>Visual Change:</strong>{' '}
                              {activeVariant.metadata_json.transformationReason}
                            </div>
                          </div>
                        )}

                      {ch.nameEtymologyAndMeaning && (
                        <div className="etymology-box">
                          <strong>Name Etymology &amp; Meaning:</strong>{' '}
                          {ch.nameEtymologyAndMeaning}
                        </div>
                      )}

                      <AdditionalNamesSection
                        additionalNames={knownNamesUpToHere}
                        viewChapterNumber={chapter.chapter_number}
                      />

                      {traitEntries.length > 0 && (
                        <div className="traits-row">
                          {traitEntries.map((entry, idx) => (
                            <span
                              key={idx}
                              className="trait-chip"
                              title={
                                entry.chapterLabel
                                  ? `First revealed in ${entry.chapterLabel}`
                                  : undefined
                              }
                            >
                              <span>{entry.trait}</span>
                              {entry.chapterLabel && (
                                <span className="trait-first-chapter">{entry.chapterLabel}</span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="visual-card-prose">{ch.chapterSynopsis}</p>
                    </VisualCard>
                  );
                })}
              </div>
            ) : (
              <p style={{ color: 'var(--ink-muted)' }}>No named characters extracted for this chapter.</p>
            )}
          </div>

          {/* 4. Important Locations */}
          {analysis.importantLocations?.length > 0 && (
            <div className="section-block">
              <div className="section-header">
                <h2 className="section-title">
                  <MapPin size={20} style={{ color: 'var(--accent-primary)' }} />
                  Important Locations ({analysis.importantLocations.length})
                </h2>
              </div>
              <div className="visual-cards-grid">
                {analysis.importantLocations.map((loc) => {
                  const ent = entityMap.get(`location::${normalizeKey(loc.name)}`);
                  const isReused = Boolean(
                    ent && ent.first_chapter_number < chapter.chapter_number
                  );
                  return (
                    <VisualCard
                      key={ent?.id || `${chapter.id}-${loc.name}`}
                      entity={ent}
                      title={loc.name}
                      subtitle={
                        ent ? `Established in Ch. ${ent.first_chapter_number}` : undefined
                      }
                      entityType="location"
                      entityDescription={loc.significance || ''}
                      isNew={Boolean(loc.isNew)}
                      isReusedPortrait={isReused}
                      visualPrompt={ent?.visual_prompt || loc.visualPrompt}
                      aiGenUnlocked={aiGenUnlocked}
                      generating={Boolean(ent && busyImageIds.has(ent.id))}
                      uploading={Boolean(ent && uploadingImageIds.has(ent.id))}
                      locking={Boolean(ent && lockingImageIds?.has(ent.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
                      onToggleImageLock={onToggleImageLock}
                      onPromptCopied={onPromptCopied}
                    >
                      <p className="visual-card-prose">{loc.significance}</p>
                    </VisualCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Important Items & Objects */}
          {analysis.importantItems?.length > 0 && (
            <div className="section-block">
              <div className="section-header">
                <h2 className="section-title">
                  <Package size={20} style={{ color: 'var(--accent-primary)' }} />
                  Important Items &amp; Objects ({analysis.importantItems.length})
                </h2>
              </div>
              <div className="visual-cards-grid">
                {analysis.importantItems.map((item) => {
                  const ent = entityMap.get(`item::${normalizeKey(item.name)}`);
                  const isReused = Boolean(
                    ent && ent.first_chapter_number < chapter.chapter_number
                  );
                  return (
                    <VisualCard
                      key={ent?.id || `${chapter.id}-${item.name}`}
                      entity={ent}
                      title={item.name}
                      subtitle={
                        ent ? `Introduced in Ch. ${ent.first_chapter_number}` : undefined
                      }
                      entityType="item"
                      entityDescription={item.functionAndSignificance || ''}
                      isNew={Boolean(item.isNew)}
                      isReusedPortrait={isReused}
                      visualPrompt={ent?.visual_prompt || item.visualPrompt}
                      aiGenUnlocked={aiGenUnlocked}
                      generating={Boolean(ent && busyImageIds.has(ent.id))}
                      uploading={Boolean(ent && uploadingImageIds.has(ent.id))}
                      locking={Boolean(ent && lockingImageIds?.has(ent.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
                      onToggleImageLock={onToggleImageLock}
                      onPromptCopied={onPromptCopied}
                    >
                      <p className="visual-card-prose">{item.functionAndSignificance}</p>
                    </VisualCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5b. Dungeon Crawler Carl Achievements */}
          {isDccBook && analysis.achievements?.length > 0 && (
            <div className="section-block" id="achievements-section">
              <div className="section-header">
                <h2 className="section-title">
                  <Trophy size={20} style={{ color: 'var(--accent-primary)' }} />
                  Achievements Won ({analysis.achievements.length})
                </h2>
              </div>
              <div className="visual-cards-grid">
                {analysis.achievements.map((ach, idx) => {
                  const ent = entityMap.get(`achievement::${normalizeKey(ach.name)}`);
                  const isReused = Boolean(
                    ent && ent.first_chapter_number < chapter.chapter_number
                  );
                  const tierMod = getAchievementClassModifier(ach.achievementClass);
                  return (
                    <VisualCard
                      key={ent?.id ? `${ent.id}-${ach.recipient || idx}` : `${chapter.id}-ach-${ach.name}-${idx}`}
                      entity={ent}
                      title={ach.name}
                      subtitle={
                        ach.recipient ? `Won by ${ach.recipient}` : undefined
                      }
                      entityType="achievement"
                      entityDescription={ach.descriptionAndReward || ''}
                      isNew={Boolean(ach.isNew)}
                      isReusedPortrait={isReused}
                      visualPrompt={ent?.visual_prompt || ach.visualPrompt}
                      aiGenUnlocked={aiGenUnlocked}
                      generating={Boolean(ent && busyImageIds.has(ent.id))}
                      uploading={Boolean(ent && uploadingImageIds.has(ent.id))}
                      locking={Boolean(ent && lockingImageIds?.has(ent.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
                      onToggleImageLock={onToggleImageLock}
                      onPromptCopied={onPromptCopied}
                    >
                      <div className="achievement-meta-row">
                        <span className={`badge-tier ${tierMod}`}>
                          {ach.achievementClass || 'Standard'} Class
                        </span>
                        {ach.recipient && (
                          <span className="badge badge-neutral">
                            Recipient: {ach.recipient}
                          </span>
                        )}
                      </div>
                      {ach.descriptionAndReward && (
                        <p className="visual-card-prose">{ach.descriptionAndReward}</p>
                      )}
                    </VisualCard>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6. Running Themes */}
          {analysis.runningThemes?.length > 0 && (
            <div className="section-block">
              <div className="section-header">
                <h2 className="section-title">
                  <Flame size={20} style={{ color: 'var(--accent-primary)' }} />
                  Running Themes ({analysis.runningThemes.length})
                </h2>
              </div>
              <div className="themes-grid">
                {analysis.runningThemes.map((t, idx) => (
                  <article key={idx} className="theme-card">
                    <h4>{t.theme}</h4>
                    <p>{t.chapterDevelopment}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* 7. Chapter Plot Grid Beats */}
          {analysis.plotGridUpdates?.length > 0 && (
            <div className="section-block">
              <div className="section-header">
                <h2 className="section-title">
                  <Grid3X3 size={20} style={{ color: 'var(--accent-primary)' }} />
                  Plot Grid Updates
                </h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    id="section-mini-plot-grid-btn"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowMiniPlotGrid(true)}
                  >
                    <Grid3X3 size={14} />
                    Mini Plot Grid
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onJumpToPlotGrid}
                  >
                    <Compass size={14} />
                    Open Full Plot Grid
                  </button>
                </div>
              </div>
              <div className="themes-grid">
                {analysis.plotGridUpdates.map((beat, idx) => (
                  <article key={idx} className="theme-card">
                    <div style={{ marginBottom: 8 }}>
                      <span
                        className={`badge ${
                          beat.isMainPlot ? 'badge-main-plot' : 'badge-neutral'
                        }`}
                      >
                        {beat.plotColumnName}
                      </span>
                    </div>
                    <p>{beat.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowRawText((v) => !v)}
            >
              {showRawText ? 'Hide Original Chapter Text' : 'Inspect Original Chapter Text'}
            </button>
          </div>
        </>
      )}

      {showRawText && (
        <div className="editorial-panel" style={{ marginTop: 14 }}>
          <h3>Original Manuscript Text &mdash; Chapter {chapter.chapter_number}</h3>
          <div
            style={{
              whiteSpace: 'pre-wrap',
              fontFamily: 'var(--font-serif)',
              fontSize: '1.02rem',
              lineHeight: 1.75,
              color: 'var(--ink-secondary)',
              maxHeight: 420,
              overflowY: 'auto',
              paddingRight: 8,
            }}
          >
            {chapter.raw_text}
          </div>
        </div>
      )}

      {showMiniPlotGrid && (
        <MiniPlotGridModal
          bookTitle={book.title}
          chapters={chapters}
          chapter={chapter}
          plotGridCells={plotGridCells}
          onClose={() => setShowMiniPlotGrid(false)}
          onSelectChapter={onSelectChapter}
          onJumpToFullPlotGrid={onJumpToPlotGrid}
          onScanPlotCell={onScanPlotCell}
        />
      )}
    </section>
  );
}
