export const DEFAULT_ROLLING_STATE = Object.freeze({
  seenCharacters: [],
  characterAliases: {},
  runningThemes: [],
  establishedLocations: [],
  establishedItems: [],
  subplotColumns: ['Main Plot'],
});

export function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function cleanLabel(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function isDungeonCrawlerCarlBook(bookOrMeta) {
  const title = String(bookOrMeta?.title || bookOrMeta?.bookTitle || '').trim();
  const author = String(bookOrMeta?.author || '').trim();

  if (/matt\s+dinniman/i.test(author)) {
    return true;
  }

  return /\b(?:dungeon\s+crawler\s+carl|carl['’]?s\s+doomsday\s+scenario|(?:the\s+)?dungeon\s+anarchist['’]?s\s+cookbook|(?:the\s+)?gate\s+of\s+the\s+feral\s+gods|(?:the\s+)?butcher['’]?s\s+masquerade|(?:the\s+)?eye\s+of\s+the\s+bedlam\s+bride|this\s+inevitable\s+ruin)\b/i.test(
    title
  );
}

export function sanitizeRollingState(state) {
  const raw = state && typeof state === 'object' ? state : {};
  const dedupeList = (items) => {
    const seen = new Set();
    const result = [];
    for (const item of Array.isArray(items) ? items : []) {
      const cleaned = cleanLabel(item);
      const key = normalizeKey(cleaned);
      if (cleaned && !seen.has(key)) {
        seen.add(key);
        result.push(cleaned);
      }
    }
    return result;
  };

  const characterAliases = {};
  if (raw.characterAliases && typeof raw.characterAliases === 'object') {
    for (const [alias, canonical] of Object.entries(raw.characterAliases)) {
      const cleanAlias = cleanLabel(alias);
      const cleanCanonical = cleanLabel(canonical);
      if (cleanAlias && cleanCanonical) {
        characterAliases[cleanAlias] = cleanCanonical;
      }
    }
  }

  const rawSubplots = dedupeList(raw.subplotColumns || []);
  const withoutMain = rawSubplots.filter((col) => normalizeKey(col) !== 'main plot');

  return {
    seenCharacters: dedupeList(raw.seenCharacters),
    characterAliases,
    runningThemes: dedupeList(raw.runningThemes),
    establishedLocations: dedupeList(raw.establishedLocations),
    establishedItems: dedupeList(raw.establishedItems),
    subplotColumns: ['Main Plot', ...withoutMain],
  };
}

function buildCanonicalMap(list) {
  const map = new Map();
  for (const item of list) {
    const cleaned = cleanLabel(item);
    const key = normalizeKey(cleaned);
    if (cleaned && !map.has(key)) {
      map.set(key, cleaned);
    }
  }
  return map;
}

function isTitleNameType(nameType) {
  const value = cleanLabel(nameType);
  if (!value) return false;
  if (
    /courtesy|milk|baby|pet|childhood|sobriquet|art name|pen name|former\s*\/\s*original\s*name|original name|given name|alias\s*\/\s*nickname|nickname/i.test(
      value
    )
  ) {
    return false;
  }
  return /title|rank|office|position|post|station|lordship|noble|royal|military/i.test(value);
}

function mergeAdditionalNames(existingList = [], incomingList = [], chapterNumber = 1) {
  const byKey = new Map();

  for (let i = 0; i < (existingList || []).length; i += 1) {
    const entry = existingList[i];
    const name = cleanLabel(entry?.name);
    if (!name) continue;
    const entryChapter = Number(entry?.firstChapterNumber);
    // Discard legacy entries without an explicit firstChapterNumber AND entries originating in `chapterNumber`
    if (!Number.isFinite(entryChapter) || entryChapter <= 0 || entryChapter === chapterNumber) {
      continue;
    }
    const key = normalizeKey(name);
    const existingFormer = Number(entry?.formerFromChapter);
    const prevIsTitle =
      typeof entry?.isTitleOrRank === 'boolean'
        ? entry.isTitleOrRank
        : isTitleNameType(entry?.nameType);

    byKey.set(key, {
      name,
      nameType: cleanLabel(entry?.nameType || 'Alias'),
      isTitleOrRank: prevIsTitle,
      etymologyAndMeaning: cleanLabel(entry?.etymologyAndMeaning || ''),
      firstChapterNumber: entryChapter,
      chronologicalOrder: Number.isFinite(Number(entry?.chronologicalOrder))
        ? Number(entry.chronologicalOrder)
        : i,
      ...(Number.isFinite(existingFormer) && existingFormer > 0 && existingFormer !== chapterNumber
        ? { formerFromChapter: existingFormer }
        : {}),
    });
  }

  for (let i = 0; i < (incomingList || []).length; i += 1) {
    const entry = incomingList[i];
    const name = cleanLabel(entry?.name);
    if (!name) continue;
    const key = normalizeKey(name);
    const prev = byKey.get(key);
    const nextType = cleanLabel(entry?.nameType || prev?.nameType || 'Alias');
    const nextEtym = cleanLabel(entry?.etymologyAndMeaning || prev?.etymologyAndMeaning || '');
    const firstChapterNumber = prev?.firstChapterNumber
      ? Math.min(prev.firstChapterNumber, chapterNumber)
      : chapterNumber;
    const isTitleOrRank =
      typeof prev?.isTitleOrRank === 'boolean'
        ? prev.isTitleOrRank
        : typeof entry?.isTitleOrRank === 'boolean'
          ? entry.isTitleOrRank
          : isTitleNameType(nextType);
    const statusInCh = cleanLabel(entry?.titleStatusInChapter || '').toLowerCase();
    const incomingFormerFc =
      isTitleOrRank && statusInCh === 'former' ? chapterNumber : undefined;
    const formerFromChapter =
      prev?.formerFromChapter && incomingFormerFc
        ? Math.min(prev.formerFromChapter, incomingFormerFc)
        : prev?.formerFromChapter ?? incomingFormerFc;

    byKey.set(key, {
      name: prev?.name || name,
      nameType: nextType,
      isTitleOrRank,
      etymologyAndMeaning: nextEtym,
      firstChapterNumber,
      chronologicalOrder: Number.isFinite(Number(prev?.chronologicalOrder))
        ? Number(prev.chronologicalOrder)
        : i,
      ...(formerFromChapter ? { formerFromChapter } : {}),
    });
  }

  return Array.from(byKey.values()).sort(
    (a, b) =>
      Number(Boolean(a.isTitleOrRank)) - Number(Boolean(b.isTitleOrRank)) ||
      (a.firstChapterNumber || 1) - (b.firstChapterNumber || 1) ||
      (a.chronologicalOrder || 0) - (b.chronologicalOrder || 0)
  );
}

/**
 * Deterministically reconstructs a Rolling Story State from an ordered list
 * of completed chapters (e.g. chapters 1..N-1) so re-analyzing an earlier chapter
 * never leaks knowledge from later chapters.
 */
export function buildRollingStateFromChapters(chapters = []) {
  const ordered = [...(chapters || [])]
    .filter((ch) => ch && ch.analysis_json)
    .sort((a, b) => Number(a.chapter_number) - Number(b.chapter_number));

  const seenCharMap = new Map();
  const characterAliases = {};
  const themeMap = new Map();
  const locationMap = new Map();
  const itemMap = new Map();
  const subplotMap = new Map([['main plot', 'Main Plot']]);

  for (const ch of ordered) {
    const a = ch.analysis_json || {};
    for (const char of Array.isArray(a.characters) ? a.characters : []) {
      const name = cleanLabel(char?.canonicalName);
      const key = normalizeKey(name);
      if (name && !seenCharMap.has(key)) {
        seenCharMap.set(key, name);
      }
      const canonical = seenCharMap.get(key) || name;
      for (const add of Array.isArray(char?.additionalNames) ? char.additionalNames : []) {
        const alias = cleanLabel(add?.name);
        if (alias && canonical) {
          characterAliases[alias] = canonical;
        }
      }
    }
    for (const loc of Array.isArray(a.importantLocations) ? a.importantLocations : []) {
      const name = cleanLabel(loc?.name);
      const key = normalizeKey(name);
      if (name && !locationMap.has(key)) locationMap.set(key, name);
    }
    for (const item of Array.isArray(a.importantItems) ? a.importantItems : []) {
      const name = cleanLabel(item?.name);
      const key = normalizeKey(name);
      if (name && !itemMap.has(key)) itemMap.set(key, name);
    }
    for (const theme of Array.isArray(a.runningThemes) ? a.runningThemes : []) {
      const name = cleanLabel(theme?.theme);
      const key = normalizeKey(name);
      if (name && !themeMap.has(key)) themeMap.set(key, name);
    }
    for (const beat of Array.isArray(a.plotGridUpdates) ? a.plotGridUpdates : []) {
      const col = cleanLabel(beat?.plotColumnName);
      const key = normalizeKey(col);
      if (col && key !== 'main plot' && !subplotMap.has(key)) {
        subplotMap.set(key, col);
      }
    }
  }

  return sanitizeRollingState({
    seenCharacters: Array.from(seenCharMap.values()),
    characterAliases,
    runningThemes: Array.from(themeMap.values()),
    establishedLocations: Array.from(locationMap.values()),
    establishedItems: Array.from(itemMap.values()),
    subplotColumns: Array.from(subplotMap.values()),
  });
}

/**
 * Reconciles AI structured chapter analysis against the book's rolling state
 * and existing canonical entities in the database.
 *
 * - Enforces deterministic `isNew` flags for characters (true ONLY on first appearance)
 * - Resolves canonical casing and aliases (courtesy names, milk names, sobriquets)
 * - Produces entity upsert records (including chapter Setting & Plot Scene visual cards)
 * - Produces plot_grid_cells upsert records
 */
export function reconcileChapterAnalysis({
  previousRollingState,
  existingEntities = [],
  rawAnalysis,
  chapterNumber,
  chapterTitle,
  bookTitle = '',
  author = '',
}) {
  const state = sanitizeRollingState(previousRollingState);

  const entityLookup = new Map();
  for (const ent of existingEntities) {
    entityLookup.set(`${ent.entity_type}::${normalizeKey(ent.name)}`, ent);
  }

  const seenCharMap = buildCanonicalMap(state.seenCharacters);
  const themeMap = buildCanonicalMap(state.runningThemes);
  const locationMap = buildCanonicalMap(state.establishedLocations);
  const itemMap = buildCanonicalMap(state.establishedItems);
  const subplotMap = buildCanonicalMap(state.subplotColumns);

  // Build alias -> canonicalName lookup (normalized key -> { aliasDisplay, canonicalName })
  const aliasToCanonical = new Map();
  for (const [alias, canonical] of Object.entries(state.characterAliases || {})) {
    const aKey = normalizeKey(alias);
    if (aKey && canonical) {
      aliasToCanonical.set(aKey, { alias: cleanLabel(alias), canonicalName: cleanLabel(canonical) });
    }
  }

  // Also index existing DB entities & their additionalNames into canonical maps
  for (const ent of existingEntities) {
    const key = normalizeKey(ent.name);
    if (ent.entity_type === 'character') {
      if (ent.first_chapter_number < chapterNumber && !seenCharMap.has(key)) {
        seenCharMap.set(key, ent.name);
      }
      const addNames = Array.isArray(ent.metadata_json?.additionalNames)
        ? ent.metadata_json.additionalNames
        : [];
      for (const add of addNames) {
        const aKey = normalizeKey(add?.name);
        if (aKey && !aliasToCanonical.has(aKey)) {
          aliasToCanonical.set(aKey, { alias: cleanLabel(add.name), canonicalName: ent.name });
        }
      }
    }
    if (ent.entity_type === 'location' && ent.first_chapter_number < chapterNumber) {
      if (!locationMap.has(key)) locationMap.set(key, ent.name);
    }
    if (ent.entity_type === 'item' && ent.first_chapter_number < chapterNumber) {
      if (!itemMap.has(key)) itemMap.set(key, ent.name);
    }
  }

  const entityUpserts = [];

  // 1. Summary & Setting
  const summaryAndSetting = {
    chapterSummary: cleanLabel(rawAnalysis?.summaryAndSetting?.chapterSummary || ''),
    timePeriod: cleanLabel(rawAnalysis?.summaryAndSetting?.timePeriod || ''),
    atmosphere: cleanLabel(rawAnalysis?.summaryAndSetting?.atmosphere || ''),
    backdrop: cleanLabel(rawAnalysis?.summaryAndSetting?.backdrop || ''),
    visualPrompt: cleanLabel(rawAnalysis?.summaryAndSetting?.visualPrompt || ''),
  };

  const cleanChTitle = cleanLabel(chapterTitle);
  const isPrologueSection = /^(prologue|opening\s*\/\s*prologue|preface|foreword)\b/i.test(
    cleanChTitle
  );
  const isEpilogueSection = /^(epilogue|afterword)\b/i.test(cleanChTitle);
  const sectionEntityPrefix = isPrologueSection
    ? 'Prologue'
    : isEpilogueSection
      ? 'Epilogue'
      : `Chapter ${chapterNumber}`;

  const settingName = `${sectionEntityPrefix} Setting`;
  const existingSetting =
    entityLookup.get(`setting::${normalizeKey(settingName)}`) ||
    entityLookup.get(`setting::${normalizeKey(`Chapter ${chapterNumber} Setting`)}`);
  entityUpserts.push({
    entity_type: 'setting',
    name: existingSetting?.name || settingName,
    first_chapter_number: chapterNumber,
    visual_prompt: summaryAndSetting.visualPrompt || existingSetting?.visual_prompt || '',
    metadata_json: {
      chapterNumber,
      chapterTitle: cleanChTitle,
      timePeriod: summaryAndSetting.timePeriod,
      atmosphere: summaryAndSetting.atmosphere,
      backdrop: summaryAndSetting.backdrop,
    },
    preserveImage: Boolean(existingSetting?.image_url),
  });

  // 2. Plot & Central Conflict
  const plotAndConflict = {
    keyEvents: (Array.isArray(rawAnalysis?.plotAndConflict?.keyEvents)
      ? rawAnalysis.plotAndConflict.keyEvents
      : []
    )
      .map(cleanLabel)
      .filter(Boolean),
    centralConflict: cleanLabel(rawAnalysis?.plotAndConflict?.centralConflict || ''),
    visualPrompt: cleanLabel(rawAnalysis?.plotAndConflict?.visualPrompt || ''),
  };

  const plotSceneName = `${sectionEntityPrefix} Plot Scene`;
  const existingPlotScene =
    entityLookup.get(`plot_scene::${normalizeKey(plotSceneName)}`) ||
    entityLookup.get(`plot_scene::${normalizeKey(`Chapter ${chapterNumber} Plot Scene`)}`);
  entityUpserts.push({
    entity_type: 'plot_scene',
    name: existingPlotScene?.name || plotSceneName,
    first_chapter_number: chapterNumber,
    visual_prompt: plotAndConflict.visualPrompt || existingPlotScene?.visual_prompt || '',
    metadata_json: {
      chapterNumber,
      chapterTitle: cleanChTitle,
      centralConflict: plotAndConflict.centralConflict,
      keyEvents: plotAndConflict.keyEvents,
    },
    preserveImage: Boolean(existingPlotScene?.image_url),
  });

  // 3. Characters (deterministic isNew check + alias consolidation)
  const chapterSeenCharKeys = new Set();
  const characters = [];

  for (const rawChar of Array.isArray(rawAnalysis?.characters) ? rawAnalysis.characters : []) {
    const rawName = cleanLabel(rawChar?.canonicalName);
    if (!rawName) continue;

    // Resolve alias -> canonical name if this character was previously recorded under another name
    const rawKey = normalizeKey(rawName);
    const aliasMatch = aliasToCanonical.get(rawKey);
    const resolvedCanonical = aliasMatch?.canonicalName || rawName;
    const key = normalizeKey(resolvedCanonical);

    if (chapterSeenCharKeys.has(key)) continue;
    chapterSeenCharKeys.add(key);

    const existing = entityLookup.get(`character::${key}`);
    const canonicalName = existing?.name || seenCharMap.get(key) || resolvedCanonical;

    // Strictly true ONLY if the character has not appeared in any earlier chapter
    const appearedBefore =
      (existing && existing.first_chapter_number < chapterNumber) ||
      (!existing && (seenCharMap.has(key) || Boolean(aliasMatch)));
    const isNew = !appearedBefore;

    if (!seenCharMap.has(key)) {
      seenCharMap.set(key, canonicalName);
    }

    const traits = (Array.isArray(rawChar?.traitsAndCharacteristics)
      ? rawChar.traitsAndCharacteristics
      : []
    )
      .map(cleanLabel)
      .filter(Boolean);

    const rawAdditional = (Array.isArray(rawChar?.additionalNames) ? rawChar.additionalNames : [])
      .map((item) => ({
        name: cleanLabel(item?.name),
        nameType: cleanLabel(item?.nameType || 'Alias'),
        ...(typeof item?.isTitleOrRank === 'boolean' ? { isTitleOrRank: item.isTitleOrRank } : {}),
        ...(item?.titleStatusInChapter
          ? { titleStatusInChapter: cleanLabel(item.titleStatusInChapter) }
          : {}),
        etymologyAndMeaning: cleanLabel(item?.etymologyAndMeaning || ''),
      }))
      .filter((item) => item.name && normalizeKey(item.name) !== key);

    const prevMeta = existing?.metadata_json && typeof existing.metadata_json === 'object'
      ? existing.metadata_json
      : {};
    const mergedAdditionalNames = mergeAdditionalNames(
      Array.isArray(prevMeta.additionalNames) ? prevMeta.additionalNames : [],
      rawAdditional,
      chapterNumber
    );

    // Knowledge known as of `chapterNumber` (excludes any titles/aliases discovered in later chapters)
    const knownNamesUpToChapter = mergedAdditionalNames.filter(
      (entry) =>
        Number.isFinite(Number(entry.firstChapterNumber)) &&
        Number(entry.firstChapterNumber) <= chapterNumber
    );

    // Register additional names known up to this chapter in aliasToCanonical
    for (const add of knownNamesUpToChapter) {
      const aKey = normalizeKey(add.name);
      if (aKey && aKey !== key && !aliasToCanonical.has(aKey)) {
        aliasToCanonical.set(aKey, { alias: add.name, canonicalName });
      }
    }

    const hasVisualTransformation = Boolean(
      existing &&
        chapterNumber > existing.first_chapter_number &&
        rawChar?.hasVisualTransformation &&
        cleanLabel(rawChar?.visualPrompt || '')
    );
    const visualTransformationReason = hasVisualTransformation
      ? cleanLabel(rawChar?.visualTransformationReason || 'Visual appearance changed in this chapter.')
      : '';

    const prevTraitFirst =
      prevMeta.traitFirstChapters && typeof prevMeta.traitFirstChapters === 'object'
        ? prevMeta.traitFirstChapters
        : {};
    const traitFirstChapters = {};
    for (const prevTrait of Array.isArray(prevMeta.traits) ? prevMeta.traits : []) {
      const tKey = normalizeKey(prevTrait);
      if (!tKey) continue;
      const recorded = Number(prevTraitFirst[tKey]);
      traitFirstChapters[tKey] =
        Number.isFinite(recorded) && recorded > 0
          ? recorded
          : Number(existing?.first_chapter_number) || chapterNumber;
    }
    for (const [rawKey, chNum] of Object.entries(prevTraitFirst)) {
      const tKey = normalizeKey(rawKey);
      const num = Number(chNum);
      if (tKey && Number.isFinite(num) && num > 0) {
        traitFirstChapters[tKey] =
          traitFirstChapters[tKey] !== undefined
            ? Math.min(traitFirstChapters[tKey], num)
            : num;
      }
    }
    for (const trait of traits) {
      const tKey = normalizeKey(trait);
      if (!tKey) continue;
      traitFirstChapters[tKey] =
        traitFirstChapters[tKey] !== undefined
          ? Math.min(traitFirstChapters[tKey], chapterNumber)
          : chapterNumber;
    }

    const traitDetails = traits.map((trait) => ({
      trait,
      firstChapterNumber: traitFirstChapters[normalizeKey(trait)] ?? chapterNumber,
    }));

    const normalizedChar = {
      canonicalName,
      isNew,
      nameEtymologyAndMeaning: cleanLabel(rawChar?.nameEtymologyAndMeaning || ''),
      additionalNames: knownNamesUpToChapter,
      traitsAndCharacteristics: traits,
      traitDetails,
      chapterSynopsis: cleanLabel(rawChar?.chapterSynopsis || ''),
      hasVisualTransformation,
      visualTransformationReason,
      visualPrompt: cleanLabel(rawChar?.visualPrompt || ''),
    };
    characters.push(normalizedChar);

    const prevAppearances = Array.isArray(prevMeta.appearances) ? prevMeta.appearances : [];
    const appearances = Array.from(new Set([...prevAppearances, chapterNumber])).sort((a, b) => a - b);
    const mergedTraits = [];
    const seenTraitKeys = new Set();
    for (const trait of [...(Array.isArray(prevMeta.traits) ? prevMeta.traits : []), ...traits]) {
      const tKey = normalizeKey(trait);
      if (tKey && !seenTraitKeys.has(tKey)) {
        seenTraitKeys.add(tKey);
        mergedTraits.push(cleanLabel(trait));
      }
    }
    const chapterSynopses = {
      ...(prevMeta.chapterSynopses || {}),
      [chapterNumber]: normalizedChar.chapterSynopsis,
    };

    entityUpserts.push({
      entity_type: 'character',
      name: canonicalName,
      first_chapter_number: existing
        ? Math.min(existing.first_chapter_number, chapterNumber)
        : chapterNumber,
      visual_prompt:
        existing?.visual_prompt && existing.first_chapter_number < chapterNumber
          ? existing.visual_prompt
          : normalizedChar.visualPrompt || existing?.visual_prompt || '',
      metadata_json: {
        nameEtymologyAndMeaning:
          normalizedChar.nameEtymologyAndMeaning || prevMeta.nameEtymologyAndMeaning || '',
        additionalNames: mergedAdditionalNames,
        traits: mergedTraits,
        traitFirstChapters,
        appearances,
        chapterSynopses,
        latestSynopsis: normalizedChar.chapterSynopsis,
      },
      preserveImage: Boolean(existing?.image_url),
    });

    // If the character undergoes a major permanent visual change in this later chapter
    // (e.g., Xiahou Dun losing his eye and wearing an eyepatch), create a chapter-scoped
    // portrait variant effective from `chapterNumber` onward without altering earlier chapters.
    if (hasVisualTransformation) {
      const variantName = `${canonicalName} (Ch. ${chapterNumber}+)`;
      const existingVariant = entityLookup.get(
        `character_variant::${normalizeKey(variantName)}`
      );
      entityUpserts.push({
        entity_type: 'character_variant',
        name: existingVariant?.name || variantName,
        first_chapter_number: chapterNumber,
        visual_prompt: normalizedChar.visualPrompt,
        metadata_json: {
          parentCharacterName: canonicalName,
          effectiveFromChapter: chapterNumber,
          transformationReason: visualTransformationReason,
        },
        preserveImage: Boolean(existingVariant?.image_url),
      });
    }
  }

  // 4. Important Locations
  const chapterSeenLocKeys = new Set();
  const importantLocations = [];

  for (const rawLoc of Array.isArray(rawAnalysis?.importantLocations)
    ? rawAnalysis.importantLocations
    : []) {
    const rawName = cleanLabel(rawLoc?.name);
    if (!rawName) continue;
    const key = normalizeKey(rawName);
    if (chapterSeenLocKeys.has(key)) continue;
    chapterSeenLocKeys.add(key);

    const existing = entityLookup.get(`location::${key}`);
    const canonicalName = existing?.name || locationMap.get(key) || rawName;
    const isNew =
      !((existing && existing.first_chapter_number < chapterNumber) ||
        (!existing && locationMap.has(key)));

    if (!locationMap.has(key)) {
      locationMap.set(key, canonicalName);
    }

    const normalizedLoc = {
      name: canonicalName,
      isNew,
      significance: cleanLabel(rawLoc?.significance || ''),
      visualPrompt: cleanLabel(rawLoc?.visualPrompt || ''),
    };
    importantLocations.push(normalizedLoc);

    const prevMeta = existing?.metadata_json && typeof existing.metadata_json === 'object'
      ? existing.metadata_json
      : {};
    const appearances = Array.from(
      new Set([...(Array.isArray(prevMeta.appearances) ? prevMeta.appearances : []), chapterNumber])
    ).sort((a, b) => a - b);

    entityUpserts.push({
      entity_type: 'location',
      name: canonicalName,
      first_chapter_number: existing
        ? Math.min(existing.first_chapter_number, chapterNumber)
        : chapterNumber,
      visual_prompt:
        existing?.visual_prompt && existing.first_chapter_number < chapterNumber
          ? existing.visual_prompt
          : normalizedLoc.visualPrompt || existing?.visual_prompt || '',
      metadata_json: {
        significance: normalizedLoc.significance || prevMeta.significance || '',
        chapterNotes: {
          ...(prevMeta.chapterNotes || {}),
          [chapterNumber]: normalizedLoc.significance,
        },
        appearances,
      },
      preserveImage: Boolean(existing?.image_url),
    });
  }

  // 5. Important Items & Objects
  const chapterSeenItemKeys = new Set();
  const importantItems = [];

  for (const rawItem of Array.isArray(rawAnalysis?.importantItems)
    ? rawAnalysis.importantItems
    : []) {
    const rawName = cleanLabel(rawItem?.name);
    if (!rawName) continue;
    const key = normalizeKey(rawName);
    if (chapterSeenItemKeys.has(key)) continue;
    chapterSeenItemKeys.add(key);

    const existing = entityLookup.get(`item::${key}`);
    const canonicalName = existing?.name || itemMap.get(key) || rawName;
    const isNew =
      !((existing && existing.first_chapter_number < chapterNumber) ||
        (!existing && itemMap.has(key)));

    if (!itemMap.has(key)) {
      itemMap.set(key, canonicalName);
    }

    const normalizedItem = {
      name: canonicalName,
      isNew,
      functionAndSignificance: cleanLabel(rawItem?.functionAndSignificance || ''),
      visualPrompt: cleanLabel(rawItem?.visualPrompt || ''),
    };
    importantItems.push(normalizedItem);

    const prevMeta = existing?.metadata_json && typeof existing.metadata_json === 'object'
      ? existing.metadata_json
      : {};
    const appearances = Array.from(
      new Set([...(Array.isArray(prevMeta.appearances) ? prevMeta.appearances : []), chapterNumber])
    ).sort((a, b) => a - b);

    entityUpserts.push({
      entity_type: 'item',
      name: canonicalName,
      first_chapter_number: existing
        ? Math.min(existing.first_chapter_number, chapterNumber)
        : chapterNumber,
      visual_prompt:
        existing?.visual_prompt && existing.first_chapter_number < chapterNumber
          ? existing.visual_prompt
          : normalizedItem.visualPrompt || existing?.visual_prompt || '',
      metadata_json: {
        functionAndSignificance:
          normalizedItem.functionAndSignificance || prevMeta.functionAndSignificance || '',
        chapterNotes: {
          ...(prevMeta.chapterNotes || {}),
          [chapterNumber]: normalizedItem.functionAndSignificance,
        },
        appearances,
      },
      preserveImage: Boolean(existing?.image_url),
    });
  }

  // 5b. Dungeon Crawler Carl Achievements (strictly scoped to DCC books)
  const allowAchievements = isDungeonCrawlerCarlBook({ title: bookTitle, author });
  const achievements = [];
  if (allowAchievements) {
    const chapterAchievementKeys = new Set();
    const chapterAchievementEntityByKey = new Map();
    for (const rawAch of Array.isArray(rawAnalysis?.achievements)
      ? rawAnalysis.achievements
      : []) {
      const rawName = cleanLabel(rawAch?.name)
        .replace(/^new\s+achievement!\s*/i, '')
        .trim();
      if (!rawName) continue;

      const rawRecipient = cleanLabel(rawAch?.recipient || 'Unknown Crawler');
      const rKey = normalizeKey(rawRecipient);
      const resolvedRecipient =
        aliasToCanonical.get(rKey)?.canonicalName ||
        seenCharMap.get(rKey) ||
        rawRecipient;

      const dedupeKey = `${normalizeKey(rawName)}::${normalizeKey(resolvedRecipient)}`;
      if (chapterAchievementKeys.has(dedupeKey)) continue;
      chapterAchievementKeys.add(dedupeKey);

      const entityKey = normalizeKey(rawName);
      const existing = entityLookup.get(`achievement::${entityKey}`);
      const canonicalName = existing?.name || rawName;
      const isNew = !(existing && existing.first_chapter_number < chapterNumber);

      const achievementClass = cleanLabel(rawAch?.achievementClass || 'Standard') || 'Standard';
      const descriptionAndReward = cleanLabel(rawAch?.descriptionAndReward || '');
      const visualPrompt = cleanLabel(rawAch?.visualPrompt || '');

      const normalizedAch = {
        name: canonicalName,
        isNew,
        recipient: resolvedRecipient,
        achievementClass,
        descriptionAndReward,
        visualPrompt,
      };
      achievements.push(normalizedAch);

      const priorChapterUpsert = chapterAchievementEntityByKey.get(entityKey);
      if (priorChapterUpsert) {
        const mergedRecipients = Array.from(
          new Set([...(priorChapterUpsert.metadata_json.recipients || []), resolvedRecipient])
        );
        priorChapterUpsert.metadata_json.recipients = mergedRecipients;
        if (!priorChapterUpsert.visual_prompt && visualPrompt) {
          priorChapterUpsert.visual_prompt = visualPrompt;
        }
        continue;
      }

      const prevMeta =
        existing?.metadata_json && typeof existing.metadata_json === 'object'
          ? existing.metadata_json
          : {};
      const prevRecipients = Array.isArray(prevMeta.recipients)
        ? prevMeta.recipients
        : prevMeta.recipient
          ? [prevMeta.recipient]
          : [];
      const recipients = Array.from(new Set([...prevRecipients, resolvedRecipient]));
      const appearances = Array.from(
        new Set([...(Array.isArray(prevMeta.appearances) ? prevMeta.appearances : []), chapterNumber])
      ).sort((a, b) => a - b);

      const achUpsert = {
        entity_type: 'achievement',
        name: canonicalName,
        first_chapter_number: existing
          ? Math.min(existing.first_chapter_number, chapterNumber)
          : chapterNumber,
        visual_prompt:
          existing?.visual_prompt && existing.first_chapter_number < chapterNumber
            ? existing.visual_prompt
            : visualPrompt || existing?.visual_prompt || '',
        metadata_json: {
          recipient: resolvedRecipient,
          recipients,
          achievementClass: achievementClass || prevMeta.achievementClass || 'Standard',
          descriptionAndReward: descriptionAndReward || prevMeta.descriptionAndReward || '',
          chapterNotes: {
            ...(prevMeta.chapterNotes || {}),
            [chapterNumber]: {
              recipient: resolvedRecipient,
              achievementClass,
              descriptionAndReward,
            },
          },
          appearances,
        },
        preserveImage: Boolean(existing?.image_url),
      };
      chapterAchievementEntityByKey.set(entityKey, achUpsert);
      entityUpserts.push(achUpsert);
    }
  }

  // 6. Running Themes
  const chapterThemeKeys = new Set();
  const runningThemes = [];
  for (const rawTheme of Array.isArray(rawAnalysis?.runningThemes)
    ? rawAnalysis.runningThemes
    : []) {
    const rawName = cleanLabel(rawTheme?.theme);
    if (!rawName) continue;
    const key = normalizeKey(rawName);
    if (chapterThemeKeys.has(key)) continue;
    chapterThemeKeys.add(key);

    const canonicalTheme = themeMap.get(key) || rawName;
    if (!themeMap.has(key)) {
      themeMap.set(key, canonicalTheme);
    }

    runningThemes.push({
      theme: canonicalTheme,
      chapterDevelopment: cleanLabel(rawTheme?.chapterDevelopment || ''),
    });
  }

  // 7. Plot Grid Updates
  const plotGridCellMap = new Map();
  for (const rawCell of Array.isArray(rawAnalysis?.plotGridUpdates)
    ? rawAnalysis.plotGridUpdates
    : []) {
    const rawCol = cleanLabel(rawCell?.plotColumnName);
    const summary = cleanLabel(rawCell?.summary);
    if (!rawCol || !summary || summary === '—' || summary === '-') continue;

    const isMain = Boolean(rawCell?.isMainPlot) || normalizeKey(rawCol) === 'main plot';
    const canonicalCol = isMain
      ? 'Main Plot'
      : subplotMap.get(normalizeKey(rawCol)) || rawCol;

    const colKey = normalizeKey(canonicalCol);
    if (!subplotMap.has(colKey)) {
      subplotMap.set(colKey, canonicalCol);
    }

    if (plotGridCellMap.has(colKey)) {
      const existingCell = plotGridCellMap.get(colKey);
      existingCell.summary = `${existingCell.summary} ${summary}`.trim();
    } else {
      plotGridCellMap.set(colKey, {
        chapter_number: chapterNumber,
        plot_column_name: canonicalCol,
        is_main_plot: isMain,
        summary,
      });
    }
  }

  const plotGridUpdates = Array.from(plotGridCellMap.values());

  const nextCharacterAliases = {};
  for (const { alias, canonicalName } of aliasToCanonical.values()) {
    nextCharacterAliases[alias] = canonicalName;
  }

  const nextRollingState = sanitizeRollingState({
    seenCharacters: Array.from(seenCharMap.values()),
    characterAliases: nextCharacterAliases,
    runningThemes: Array.from(themeMap.values()),
    establishedLocations: Array.from(locationMap.values()),
    establishedItems: Array.from(itemMap.values()),
    subplotColumns: Array.from(subplotMap.values()),
  });

  const normalizedAnalysis = {
    summaryAndSetting,
    plotAndConflict,
    characters,
    importantLocations,
    importantItems,
    ...(allowAchievements ? { achievements } : {}),
    runningThemes,
    plotGridUpdates: plotGridUpdates.map((cell) => ({
      plotColumnName: cell.plot_column_name,
      isMainPlot: cell.is_main_plot,
      summary: cell.summary,
    })),
  };

  return {
    normalizedAnalysis,
    nextRollingState,
    entityUpserts,
    plotGridCells: plotGridUpdates,
  };
}
