import { getChapterDisplayInfo } from './chapterSplitter.js';

function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Builds a map from normalized trait text -> earliest chapter_number in which
 * that trait was revealed for the character, combining persisted `traitFirstChapters`
 * metadata with chapter-by-chapter `analysis_json.characters` history (for legacy books).
 */
export function buildTraitFirstChapterMap({
  entity = null,
  canonicalName = '',
  chapters = [],
  maxChapterNumber = null,
} = {}) {
  const map = new Map();
  const targetNames = new Set();
  const baseKey = normalizeKey(canonicalName || entity?.name);
  if (baseKey) targetNames.add(baseKey);

  const entityAdditional = Array.isArray(entity?.metadata_json?.additionalNames)
    ? entity.metadata_json.additionalNames
    : [];
  for (const add of entityAdditional) {
    const k = normalizeKey(add?.name);
    if (k) targetNames.add(k);
  }

  const recordTrait = (traitLabel, chNum) => {
    const key = normalizeKey(traitLabel);
    const num = Number(chNum);
    if (!key || !Number.isFinite(num) || num <= 0) return;
    if (maxChapterNumber !== null && num > Number(maxChapterNumber)) return;
    const prev = map.get(key);
    if (prev === undefined || num < prev) {
      map.set(key, num);
    }
  };

  // 1. Persisted first-revealed map on entity.metadata_json
  const persisted = entity?.metadata_json?.traitFirstChapters;
  if (persisted && typeof persisted === 'object') {
    for (const [traitKey, chNum] of Object.entries(persisted)) {
      recordTrait(traitKey, chNum);
    }
  }

  // 2. Scan ordered chapters so existing analyzed books automatically resolve first-revealed chapters
  const orderedChapters = [...(chapters || [])].sort(
    (a, b) => Number(a.chapter_number) - Number(b.chapter_number)
  );
  for (const ch of orderedChapters) {
    const chNum = Number(ch?.chapter_number);
    if (!Number.isFinite(chNum) || chNum <= 0) continue;
    if (maxChapterNumber !== null && chNum > Number(maxChapterNumber)) continue;

    const chars = Array.isArray(ch?.analysis_json?.characters)
      ? ch.analysis_json.characters
      : [];
    for (const c of chars) {
      const cKey = normalizeKey(c?.canonicalName);
      const matchesTarget =
        (cKey && targetNames.has(cKey)) ||
        (Array.isArray(c?.additionalNames) &&
          c.additionalNames.some((a) => targetNames.has(normalizeKey(a?.name))));
      if (!matchesTarget) continue;

      if (Array.isArray(c?.traitDetails)) {
        for (const detail of c.traitDetails) {
          recordTrait(detail?.trait, detail?.firstChapterNumber ?? chNum);
        }
      }
      if (Array.isArray(c?.traitsAndCharacteristics)) {
        for (const trait of c.traitsAndCharacteristics) {
          recordTrait(trait, chNum);
        }
      }
    }
  }

  return map;
}

/**
 * Resolves display entries `{ trait, firstChapterNumber, chapterLabel }` for each trait
 * on a character description card.
 */
export function resolveTraitEntries({
  traits = [],
  traitDetails = null,
  entity = null,
  canonicalName = '',
  chapters = [],
  maxChapterNumber = null,
} = {}) {
  const firstMap = buildTraitFirstChapterMap({
    entity,
    canonicalName,
    chapters,
    maxChapterNumber,
  });

  if (Array.isArray(traitDetails)) {
    for (const detail of traitDetails) {
      const key = normalizeKey(detail?.trait);
      const num = Number(detail?.firstChapterNumber);
      if (key && Number.isFinite(num) && num > 0) {
        if (maxChapterNumber === null || num <= Number(maxChapterNumber)) {
          const prev = firstMap.get(key);
          if (prev === undefined || num < prev) firstMap.set(key, num);
        }
      }
    }
  }

  const chapterByNum = new Map();
  for (const ch of chapters || []) {
    chapterByNum.set(Number(ch.chapter_number), ch);
  }

  const fallbackNum = Number.isFinite(Number(entity?.first_chapter_number))
    ? Number(entity.first_chapter_number)
    : Number.isFinite(Number(maxChapterNumber))
      ? Number(maxChapterNumber)
      : null;

  return (Array.isArray(traits) ? traits : [])
    .map((raw) => String(raw || '').trim())
    .filter(Boolean)
    .map((trait) => {
      const key = normalizeKey(trait);
      const firstChapterNumber = firstMap.get(key) ?? fallbackNum;
      let chapterLabel = '';
      if (firstChapterNumber !== null && Number.isFinite(firstChapterNumber)) {
        const chObj = chapterByNum.get(firstChapterNumber);
        chapterLabel = chObj
          ? getChapterDisplayInfo(chObj, chapters).badgeLabel
          : `Ch. ${firstChapterNumber}`;
      }
      return {
        trait,
        firstChapterNumber,
        chapterLabel,
      };
    });
}
