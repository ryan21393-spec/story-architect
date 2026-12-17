import { useMemo, useState } from 'react';
import { Compass, Download, MapPin, Package, Search, Trophy, Upload, Users } from 'lucide-react';
import { VisualCard } from '../components/VisualCard.jsx';
import { AdditionalNamesSection } from '../components/AdditionalNamesSection.jsx';
import { getChapterDisplayInfo } from '../utils/chapterSplitter.js';
import { resolveTraitEntries } from '../utils/characterTraits.js';
import {
  getAchievementClassModifier,
  isDungeonCrawlerCarlBook,
} from '../utils/bookFeatures.js';
import { isEntityMissingImage } from '../utils/imagePrompts.js';

export function EntityIndexView({
  mode, // 'characters' | 'world'
  book,
  chapters,
  entities,
  aiGenUnlocked = false,
  busyImageIds,
  uploadingImageIds,
  lockingImageIds,
  onGenerateImage,
  onUploadImage,
  onToggleImageLock,
  onPromptCopied,
  onExportImagePrompts,
  onBulkUploadImages,
  onJumpToChapterNumber,
}) {
  const [search, setSearch] = useState('');
  const [subFilter, setSubFilter] = useState('all'); // 'all' | 'location' | 'item' | 'achievement'
  const [selectedPhaseByChar, setSelectedPhaseByChar] = useState({});
  const isDccBook = isDungeonCrawlerCarlBook(book);

  const variantsByParent = useMemo(() => {
    const map = new Map();
    for (const ent of entities || []) {
      if (ent.entity_type !== 'character_variant') continue;
      const parentKey = String(ent.metadata_json?.parentCharacterName || '')
        .trim()
        .toLowerCase();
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

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (entities || [])
      .filter((ent) => {
        if (mode === 'characters') return ent.entity_type === 'character';
        if (subFilter === 'location') return ent.entity_type === 'location';
        if (subFilter === 'item') return ent.entity_type === 'item';
        if (subFilter === 'achievement') {
          return isDccBook && ent.entity_type === 'achievement';
        }
        return (
          ent.entity_type === 'location' ||
          ent.entity_type === 'item' ||
          (isDccBook && ent.entity_type === 'achievement')
        );
      })
      .filter((ent) => {
        if (!query) return true;
        const metaText = JSON.stringify(ent.metadata_json || {}).toLowerCase();
        return ent.name.toLowerCase().includes(query) || metaText.includes(query);
      })
      .sort((a, b) => a.first_chapter_number - b.first_chapter_number || a.name.localeCompare(b.name));
  }, [entities, mode, subFilter, search, isDccBook]);

  const isCharacters = mode === 'characters';
  const chapterByNumber = useMemo(() => {
    const map = new Map();
    for (const ch of chapters || []) map.set(ch.chapter_number, ch);
    return map;
  }, [chapters]);

  return (
    <section>
      <header className="page-header">
        <div>
          <div className="page-eyebrow">{book.title} &middot; Encyclopedia</div>
          <h1>
            {isCharacters
              ? 'Character Index'
              : isDccBook
                ? 'Locations, Items & Achievements'
                : 'Locations & Items Index'}
          </h1>
          <p className="page-subtitle">
            {isCharacters
              ? 'Canonical cast registry across the full book. Generating or uploading a portrait here updates every chapter where the character appears.'
              : isDccBook
                ? 'Important places, items, and Dungeon AI Achievements tracked across chapters with persistent visual artwork.'
                : 'Important places, artifacts, and recurring objects tracked across chapters with persistent visual artwork.'}
          </p>
        </div>

        {(onExportImagePrompts || onBulkUploadImages) && (entities || []).length > 0 && (
          <div className="page-actions">
            {onExportImagePrompts && (
              <>
                <button
                  type="button"
                  id="entity-index-export-prompts-btn"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onExportImagePrompts(true)}
                  title={`Download JSON prompts for ${(entities || []).filter(isEntityMissingImage).length} entities currently missing an image`}
                >
                  <Download size={14} />
                  Export Missing Prompts (JSON)
                </button>
                <button
                  type="button"
                  id="entity-index-export-all-prompts-btn"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onExportImagePrompts(false)}
                  title={`Download JSON prompts for all ${(entities || []).length} entities`}
                >
                  <Download size={14} />
                  Export All Prompts (JSON)
                </button>
              </>
            )}
            {onBulkUploadImages && (
              <button
                type="button"
                id="entity-index-bulk-upload-btn"
                className="btn btn-secondary btn-sm"
                onClick={onBulkUploadImages}
              >
                <Upload size={14} />
                Bulk Upload Images
              </button>
            )}
          </div>
        )}
      </header>

      <div className="filter-bar">
        <div className="search-wrap">
          <Search size={16} />
          <input
            type="search"
            className="text-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isCharacters
                ? 'Search characters, traits, or etymology…'
                : isDccBook
                  ? 'Search locations, items, achievements, or recipients…'
                  : 'Search locations, items, or significance…'
            }
          />
        </div>

        {!isCharacters && (
          <div className="ingest-tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`ingest-tab ${subFilter === 'all' ? 'active' : ''}`}
              onClick={() => setSubFilter('all')}
            >
              <Compass size={14} />
              All
            </button>
            <button
              type="button"
              className={`ingest-tab ${subFilter === 'location' ? 'active' : ''}`}
              onClick={() => setSubFilter('location')}
            >
              <MapPin size={14} />
              Locations
            </button>
            <button
              type="button"
              className={`ingest-tab ${subFilter === 'item' ? 'active' : ''}`}
              onClick={() => setSubFilter('item')}
            >
              <Package size={14} />
              Items &amp; Objects
            </button>
            {isDccBook && (
              <button
                type="button"
                className={`ingest-tab ${subFilter === 'achievement' ? 'active' : ''}`}
                onClick={() => setSubFilter('achievement')}
              >
                <Trophy size={14} />
                Achievements
              </button>
            )}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            {isCharacters ? <Users size={26} /> : <Compass size={26} />}
          </div>
          <h3>
            {search
              ? 'No matching entries found'
              : `No ${isCharacters ? 'characters' : 'locations or items'} indexed yet`}
          </h3>
          <p>
            {search
              ? 'Try clearing your search query.'
              : 'Analyze chapters to populate this encyclopedia automatically.'}
          </p>
        </div>
      ) : (
        <div className="visual-cards-grid">
          {filtered.map((entity) => {
            const meta = entity.metadata_json || {};
            const appearances = Array.isArray(meta.appearances)
              ? meta.appearances
              : [entity.first_chapter_number];
            const debutChapter = chapterByNumber.get(entity.first_chapter_number);
            const debutLabel = debutChapter
              ? getChapterDisplayInfo(debutChapter, chapters).badgeLabel
              : `Ch. ${entity.first_chapter_number}`;

            const variants =
              entity.entity_type === 'character'
                ? variantsByParent.get(entity.name.trim().toLowerCase()) || []
                : [];
            const allPhases = variants.length > 0 ? [entity, ...variants] : [entity];
            const selectedPhaseId = selectedPhaseByChar[entity.id] || entity.id;
            const displayedEntity =
              allPhases.find((p) => p.id === selectedPhaseId) || entity;

            return (
              <VisualCard
                key={displayedEntity.id}
                entity={displayedEntity}
                title={entity.name}
                subtitle={
                  entity.entity_type === 'achievement'
                    ? `Achievement${meta.recipient ? ` · Won by ${meta.recipient}` : ''} · ${debutLabel}`
                    : `${
                        entity.entity_type === 'character'
                          ? 'Character'
                          : entity.entity_type === 'location'
                            ? 'Location'
                            : 'Item / Object'
                      } · Debut ${debutLabel}`
                }
                entityType={displayedEntity.entity_type}
                variantBadge={
                  displayedEntity.entity_type === 'character_variant'
                    ? `Ch. ${displayedEntity.first_chapter_number}+ Look`
                    : ''
                }
                visualPrompt={displayedEntity.visual_prompt}
                entityDescription={
                  meta.latestSynopsis ||
                  meta.significance ||
                  meta.functionAndSignificance ||
                  meta.descriptionAndReward ||
                  (Array.isArray(meta.traits) ? meta.traits.join(', ') : '')
                }
                aiGenUnlocked={aiGenUnlocked}
                generating={busyImageIds.has(displayedEntity.id)}
                uploading={uploadingImageIds.has(displayedEntity.id)}
                locking={Boolean(lockingImageIds?.has(displayedEntity.id))}
                onGenerateImage={onGenerateImage}
                onUploadImage={onUploadImage}
                onToggleImageLock={onToggleImageLock}
                onPromptCopied={onPromptCopied}
              >
                {allPhases.length > 1 && (
                  <div className="chapter-chip-list">
                    {allPhases.map((phase, idx) => (
                      <button
                        key={phase.id}
                        type="button"
                        className="chapter-jump-chip"
                        style={
                          phase.id === displayedEntity.id
                            ? {
                                background: 'var(--accent-primary)',
                                color: 'var(--ink-inverse)',
                                borderColor: 'var(--accent-primary)',
                              }
                            : undefined
                        }
                        onClick={() =>
                          setSelectedPhaseByChar((prev) => ({
                            ...prev,
                            [entity.id]: phase.id,
                          }))
                        }
                      >
                        {idx === 0 ? `Debut (${debutLabel})` : `Ch. ${phase.first_chapter_number}+`}
                      </button>
                    ))}
                  </div>
                )}

                {entity.entity_type === 'achievement' && (
                  <div className="achievement-meta-row">
                    <span
                      className={`badge-tier ${getAchievementClassModifier(meta.achievementClass)}`}
                    >
                      {meta.achievementClass || 'Standard'} Class
                    </span>
                    {Array.isArray(meta.recipients) && meta.recipients.length > 0 ? (
                      <span className="badge badge-neutral">
                        Won by: {meta.recipients.join(', ')}
                      </span>
                    ) : (
                      meta.recipient && (
                        <span className="badge badge-neutral">Won by: {meta.recipient}</span>
                      )
                    )}
                  </div>
                )}

                {meta.nameEtymologyAndMeaning && (
                  <div className="etymology-box">
                    <strong>Name Etymology &amp; Meaning:</strong> {meta.nameEtymologyAndMeaning}
                  </div>
                )}

                {entity.entity_type === 'character' && (
                  <AdditionalNamesSection additionalNames={meta.additionalNames} />
                )}

                {Array.isArray(meta.traits) && meta.traits.length > 0 && (() => {
                  const traitEntries = resolveTraitEntries({
                    traits: meta.traits,
                    entity,
                    canonicalName: entity.name,
                    chapters,
                  });
                  return (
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
                  );
                })()}

                {(meta.latestSynopsis ||
                  meta.significance ||
                  meta.functionAndSignificance ||
                  meta.descriptionAndReward) && (
                  <p className="visual-card-prose">
                    {meta.latestSynopsis ||
                      meta.significance ||
                      meta.functionAndSignificance ||
                      meta.descriptionAndReward}
                  </p>
                )}

                <div style={{ marginTop: 4 }}>
                  <div className="meta-kv-label" style={{ marginBottom: 6 }}>
                    Appearances
                  </div>
                  <div className="chapter-chip-list">
                    {appearances.map((chNum) => {
                      const target = chapterByNumber.get(chNum);
                      const chipLabel = target
                        ? getChapterDisplayInfo(target, chapters).badgeLabel
                        : `Ch. ${chNum}`;
                      return (
                        <button
                          key={chNum}
                          type="button"
                          className="chapter-jump-chip"
                          onClick={() => onJumpToChapterNumber(chNum)}
                          title={target ? target.title : `Jump to ${chipLabel}`}
                        >
                          {chipLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </VisualCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
