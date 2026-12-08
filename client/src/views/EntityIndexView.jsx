import { useMemo, useState } from 'react';
import { Compass, MapPin, Package, Search, Users } from 'lucide-react';
import { VisualCard } from '../components/VisualCard.jsx';
import { AdditionalNamesSection } from '../components/AdditionalNamesSection.jsx';
import { getChapterDisplayInfo } from '../utils/chapterSplitter.js';

export function EntityIndexView({
  mode, // 'characters' | 'world'
  book,
  chapters,
  entities,
  busyImageIds,
  uploadingImageIds,
  onGenerateImage,
  onUploadImage,
  onJumpToChapterNumber,
}) {
  const [search, setSearch] = useState('');
  const [subFilter, setSubFilter] = useState('all'); // 'all' | 'location' | 'item'

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (entities || [])
      .filter((ent) => {
        if (mode === 'characters') return ent.entity_type === 'character';
        if (subFilter === 'location') return ent.entity_type === 'location';
        if (subFilter === 'item') return ent.entity_type === 'item';
        return ent.entity_type === 'location' || ent.entity_type === 'item';
      })
      .filter((ent) => {
        if (!query) return true;
        const metaText = JSON.stringify(ent.metadata_json || {}).toLowerCase();
        return ent.name.toLowerCase().includes(query) || metaText.includes(query);
      })
      .sort((a, b) => a.first_chapter_number - b.first_chapter_number || a.name.localeCompare(b.name));
  }, [entities, mode, subFilter, search]);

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
          <h1>{isCharacters ? 'Character Index' : 'Locations & Items Index'}</h1>
          <p className="page-subtitle">
            {isCharacters
              ? 'Canonical cast registry across the full book. Generating or uploading a portrait here updates every chapter where the character appears.'
              : 'Important places, artifacts, and recurring objects tracked across chapters with persistent visual artwork.'}
          </p>
        </div>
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

            return (
              <VisualCard
                key={entity.id}
                entity={entity}
                title={entity.name}
                subtitle={`${
                  entity.entity_type === 'character'
                    ? 'Character'
                    : entity.entity_type === 'location'
                      ? 'Location'
                      : 'Item / Object'
                } · Debut ${debutLabel}`}
                entityType={entity.entity_type}
                visualPrompt={entity.visual_prompt}
                generating={busyImageIds.has(entity.id)}
                uploading={uploadingImageIds.has(entity.id)}
                onGenerateImage={onGenerateImage}
                onUploadImage={onUploadImage}
              >
                {meta.nameEtymologyAndMeaning && (
                  <div className="etymology-box">
                    <strong>Name Etymology &amp; Meaning:</strong> {meta.nameEtymologyAndMeaning}
                  </div>
                )}

                {entity.entity_type === 'character' && (
                  <AdditionalNamesSection additionalNames={meta.additionalNames} />
                )}

                {Array.isArray(meta.traits) && meta.traits.length > 0 && (
                  <div className="traits-row">
                    {meta.traits.map((trait, idx) => (
                      <span key={idx} className="trait-chip">
                        {trait}
                      </span>
                    ))}
                  </div>
                )}

                {(meta.latestSynopsis || meta.significance || meta.functionAndSignificance) && (
                  <p className="visual-card-prose">
                    {meta.latestSynopsis || meta.significance || meta.functionAndSignificance}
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
