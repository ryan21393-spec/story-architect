import { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Flame,
  Grid3X3,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { VisualCard } from '../components/VisualCard.jsx';
import { AnalysisRunnerBar } from '../components/AnalysisRunnerBar.jsx';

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
  onSelectChapter,
  onJumpToPlotGrid,
  isAnalyzingSequential,
  analyzingChapterNumber,
  analysisError,
  onStartSequentialAnalysis,
  onStopSequentialAnalysis,
  onAnalyzeSingleChapter,
  busyImageIds,
  uploadingImageIds,
  onGenerateImage,
  onUploadImage,
  onGenerateAllForChapter,
  batchImageProgress,
}) {
  const [showRawText, setShowRawText] = useState(false);

  const entityMap = useMemo(() => {
    const map = new Map();
    for (const ent of entities || []) {
      map.set(`${ent.entity_type}::${normalizeKey(ent.name)}`, ent);
    }
    return map;
  }, [entities]);

  const analysis = chapter?.analysis_json || null;
  const settingEntity = chapter
    ? entityMap.get(`setting::${normalizeKey(`Chapter ${chapter.chapter_number} Setting`)}`)
    : null;
  const plotSceneEntity = chapter
    ? entityMap.get(`plot_scene::${normalizeKey(`Chapter ${chapter.chapter_number} Plot Scene`)}`)
    : null;

  // Gather all entities associated with this chapter for "Generate All Images for Chapter"
  const chapterVisualEntities = useMemo(() => {
    if (!chapter || !analysis) return [];
    const list = [];
    if (settingEntity) list.push(settingEntity);
    if (plotSceneEntity) list.push(plotSceneEntity);
    for (const ch of analysis.characters || []) {
      const ent = entityMap.get(`character::${normalizeKey(ch.canonicalName)}`);
      if (ent) list.push(ent);
    }
    for (const loc of analysis.importantLocations || []) {
      const ent = entityMap.get(`location::${normalizeKey(loc.name)}`);
      if (ent) list.push(ent);
    }
    for (const item of analysis.importantItems || []) {
      const ent = entityMap.get(`item::${normalizeKey(item.name)}`);
      if (ent) list.push(ent);
    }
    return list;
  }, [chapter, analysis, settingEntity, plotSceneEntity, entityMap]);

  if (!chapter) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">
          <BookOpen size={26} />
        </div>
        <h2>No chapter selected</h2>
        <p>Select a chapter from the sidebar to read its literary outline.</p>
      </div>
    );
  }

  const missingChapterImages = chapterVisualEntities.filter((e) => !e.image_url);
  const isChapterBusy =
    chapter.status === 'analyzing' ||
    (isAnalyzingSequential && analyzingChapterNumber === chapter.chapter_number);

  return (
    <section>
      <AnalysisRunnerBar
        chapters={chapters}
        isRunning={isAnalyzingSequential}
        currentChapterNumber={analyzingChapterNumber}
        errorMessage={analysisError}
        onStartSequential={onStartSequentialAnalysis}
        onStopSequential={onStopSequentialAnalysis}
      />

      <header className="page-header">
        <div>
          <div className="page-eyebrow">
            {book.title} &middot; Chapter {chapter.chapter_number} of {chapters.length}
          </div>
          <h1>{chapter.title}</h1>
        </div>

        <div className="page-actions">
          <select
            aria-label="Jump to chapter"
            className="select-input"
            style={{ width: 'auto', minWidth: 190 }}
            value={chapter.id}
            onChange={(e) => onSelectChapter(e.target.value)}
          >
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                Ch. {ch.chapter_number}: {ch.title}
              </option>
            ))}
          </select>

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
            {analysis ? 'Re-analyze Chapter' : 'Analyze This Chapter'}
          </button>

          {analysis && chapterVisualEntities.length > 0 && (
            <button
              type="button"
              id="generate-all-chapter-images-btn"
              className="btn btn-primary btn-sm"
              disabled={Boolean(batchImageProgress)}
              onClick={() => onGenerateAllForChapter(chapterVisualEntities)}
              title="Generates WebP artwork for every card in this chapter that does not yet have an image"
            >
              {batchImageProgress ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Wand2 size={14} />
              )}
              {batchImageProgress
                ? `Generating ${batchImageProgress.completed}/${batchImageProgress.total}…`
                : missingChapterImages.length > 0
                  ? `Generate All Images (${missingChapterImages.length})`
                  : 'Regenerate All Images'}
            </button>
          )}
        </div>
      </header>

      {!analysis ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            {isChapterBusy ? <Loader2 size={26} className="spin" /> : <Sparkles size={26} />}
          </div>
          <h2>
            {isChapterBusy
              ? `Analyzing Chapter ${chapter.chapter_number}…`
              : 'This chapter has not been analyzed yet'}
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
                Analyze Chapter {chapter.chapter_number}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowRawText((v) => !v)}
              >
                {showRawText ? 'Hide Raw Text' : 'View Raw Chapter Text'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 1 & 2. Setting & Plot Lead Visual Cards */}
          <div className="chapter-lead-grid">
            <VisualCard
              entity={settingEntity}
              title="Chapter Summary & Setting"
              subtitle={analysis.summaryAndSetting?.timePeriod || 'Setting & Atmosphere'}
              entityType="setting"
              visualPrompt={analysis.summaryAndSetting?.visualPrompt}
              generating={Boolean(settingEntity && busyImageIds.has(settingEntity.id))}
              uploading={Boolean(settingEntity && uploadingImageIds.has(settingEntity.id))}
              onGenerateImage={onGenerateImage}
              onUploadImage={onUploadImage}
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
              entity={plotSceneEntity}
              title="Plot & Central Conflict"
              subtitle="Key narrative beats & turning point"
              entityType="plot_scene"
              visualPrompt={analysis.plotAndConflict?.visualPrompt}
              generating={Boolean(plotSceneEntity && busyImageIds.has(plotSceneEntity.id))}
              uploading={Boolean(plotSceneEntity && uploadingImageIds.has(plotSceneEntity.id))}
              onGenerateImage={onGenerateImage}
              onUploadImage={onUploadImage}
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
                  const ent = entityMap.get(`character::${normalizeKey(ch.canonicalName)}`);
                  const isReused = Boolean(
                    ent && ent.first_chapter_number < chapter.chapter_number
                  );
                  return (
                    <VisualCard
                      key={ch.canonicalName}
                      entity={ent}
                      title={ch.canonicalName}
                      subtitle={
                        ent
                          ? `First appeared in Ch. ${ent.first_chapter_number}`
                          : undefined
                      }
                      entityType="character"
                      isNew={Boolean(ch.isNew)}
                      isReusedPortrait={isReused}
                      visualPrompt={ent?.visual_prompt || ch.visualPrompt}
                      generating={Boolean(ent && busyImageIds.has(ent.id))}
                      uploading={Boolean(ent && uploadingImageIds.has(ent.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
                    >
                      {ch.nameEtymologyAndMeaning && (
                        <div className="etymology-box">
                          <strong>Name Etymology &amp; Meaning:</strong>{' '}
                          {ch.nameEtymologyAndMeaning}
                        </div>
                      )}

                      {ch.traitsAndCharacteristics?.length > 0 && (
                        <div className="traits-row">
                          {ch.traitsAndCharacteristics.map((trait, idx) => (
                            <span key={idx} className="trait-chip">
                              {trait}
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
                      key={loc.name}
                      entity={ent}
                      title={loc.name}
                      subtitle={
                        ent ? `Established in Ch. ${ent.first_chapter_number}` : undefined
                      }
                      entityType="location"
                      isNew={Boolean(loc.isNew)}
                      isReusedPortrait={isReused}
                      visualPrompt={ent?.visual_prompt || loc.visualPrompt}
                      generating={Boolean(ent && busyImageIds.has(ent.id))}
                      uploading={Boolean(ent && uploadingImageIds.has(ent.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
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
                      key={item.name}
                      entity={ent}
                      title={item.name}
                      subtitle={
                        ent ? `Introduced in Ch. ${ent.first_chapter_number}` : undefined
                      }
                      entityType="item"
                      isNew={Boolean(item.isNew)}
                      isReusedPortrait={isReused}
                      visualPrompt={ent?.visual_prompt || item.visualPrompt}
                      generating={Boolean(ent && busyImageIds.has(ent.id))}
                      uploading={Boolean(ent && uploadingImageIds.has(ent.id))}
                      onGenerateImage={onGenerateImage}
                      onUploadImage={onUploadImage}
                    >
                      <p className="visual-card-prose">{item.functionAndSignificance}</p>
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
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onJumpToPlotGrid}
                >
                  <Compass size={14} />
                  Open Full Plot Grid
                </button>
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
    </section>
  );
}
