const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const SUPPORTED_IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;

const ENTITY_TYPE_LABELS = {
  character: 'Character',
  character_variant: 'Character Variant',
  location: 'Location',
  item: 'Item',
  setting: 'Setting',
  plot_scene: 'Plot Scene',
  achievement: 'Achievement',
};

const ENTITY_TYPE_SORT_ORDER = {
  character: 1,
  character_variant: 2,
  location: 3,
  item: 4,
  setting: 5,
  plot_scene: 6,
  achievement: 7,
};

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeMatchSlug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function stripFileExtension(filename) {
  const base = String(filename || '').split(/[\\/]/).pop() || '';
  return base.replace(/\.[^.]+$/, '');
}

export function formatEntityTypeLabel(entityType) {
  const key = String(entityType || '').trim().toLowerCase();
  if (ENTITY_TYPE_LABELS[key]) return ENTITY_TYPE_LABELS[key];
  if (!key) return 'Entity';
  return key
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatEntityDisplayLabel(entity) {
  if (!entity) return '';
  const typeLabel = formatEntityTypeLabel(entity.entity_type);
  const name = String(entity.name || 'Unnamed').trim();
  return `${typeLabel}: ${name}`;
}

export function isSupportedImageUploadFile(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase().trim();
  if (mime) {
    return SUPPORTED_IMAGE_MIME_TYPES.has(mime);
  }
  const filename = String(file.name || '').trim();
  return SUPPORTED_IMAGE_EXTENSIONS.test(filename);
}

export function sortEntitiesForAssignment(entities = []) {
  return [...(entities || [])].sort((a, b) => {
    const orderA = ENTITY_TYPE_SORT_ORDER[String(a.entity_type || '').toLowerCase()] ?? 99;
    const orderB = ENTITY_TYPE_SORT_ORDER[String(b.entity_type || '').toLowerCase()] ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    const chA = Number(a.first_chapter_number) || 0;
    const chB = Number(b.first_chapter_number) || 0;
    if (chA !== chB) return chA - chB;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

function stripDuplicateTypeFromFileSlug(fileSlug, typeSlug) {
  if (!fileSlug || !typeSlug) return fileSlug;

  let result = fileSlug;
  const doublePrefix = `${typeSlug}_${typeSlug}_`;
  while (result.startsWith(doublePrefix)) {
    result = result.slice(typeSlug.length + 1);
  }

  if (result.startsWith(`${typeSlug}_`) && result.endsWith(`_${typeSlug}`)) {
    const trimmed = result.slice(0, -(typeSlug.length + 1));
    if (trimmed.length > typeSlug.length) {
      result = trimmed;
    }
  }

  if (typeSlug === 'plot_scene' && result.startsWith('plot_scene_')) {
    for (const suffix of ['_plot_scene', '_plot', '_scene']) {
      if (result.endsWith(suffix) && result.length > 'plot_scene'.length + suffix.length) {
        result = result.slice(0, -suffix.length);
        break;
      }
    }
  }

  return result;
}

function stripTypeWordsFromNameSlug(nameSlug, typeSlug) {
  if (!nameSlug || !typeSlug) return nameSlug;

  let result = nameSlug;
  const suffixes =
    typeSlug === 'plot_scene' ? ['plot_scene', 'plot', 'scene'] : [typeSlug];

  let changed = true;
  while (changed) {
    changed = false;
    for (const word of suffixes) {
      if (result.startsWith(`${word}_`) && result.length > word.length + 1) {
        result = result.slice(word.length + 1);
        changed = true;
      }
      if (result.endsWith(`_${word}`) && result.length > word.length + 1) {
        result = result.slice(0, -(word.length + 1));
        changed = true;
      }
    }
  }

  return result;
}

export function extractChapterNumberFromFilename(filename) {
  const rawStem = stripFileExtension(filename);
  const fileSlug = normalizeMatchSlug(rawStem);
  const match =
    fileSlug.match(/(?:^|_)chapter[_-]?(\d+)(?:$|_)/i) ||
    rawStem.match(/chapter[\s_-]?(\d+)/i);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function findChapterEntityByTypeAndNumber(orderedEntities, targetType, chapterNumber) {
  const candidates = orderedEntities.filter(
    (ent) => String(ent?.entity_type || '').trim().toLowerCase() === targetType
  );
  if (candidates.length === 0) return null;

  // Prefer entities whose explicit name mentions Chapter N (handles prologue chapter-number shifts)
  const byName = candidates.find((ent) => {
    const match = String(ent?.name || '').match(/chapter[\s_-]?(\d+)/i);
    return match && Number.parseInt(match[1], 10) === chapterNumber;
  });
  if (byName) return byName;

  // Fallback to stored chapterNumber metadata / first_chapter_number
  return (
    candidates.find((ent) => {
      const num = Number(ent?.metadata_json?.chapterNumber || ent?.first_chapter_number);
      return Number.isFinite(num) && num === chapterNumber;
    }) || null
  );
}

/**
 * Matches an uploaded image filename against a book's entities:
 * 1. Exact match on `{normalized_type}_{normalized_name}` (with duplicate leading/trailing type words stripped)
 * 2. Chapter N `setting` / `plot_scene` match via `/chapter[_-]?(\d+)/i`
 * 3. Exact match on `{normalized_name}`
 * 4. Entity `id` present in the filename
 */
export function matchFilenameToEntity(filename, entities = []) {
  const rawStem = stripFileExtension(filename);
  const rawStemLower = rawStem.trim().toLowerCase();
  const fileSlug = normalizeMatchSlug(rawStem);

  if ((!fileSlug && !rawStemLower) || !Array.isArray(entities) || entities.length === 0) {
    return { entity: null, matchMethod: null };
  }

  const orderedEntities = sortEntitiesForAssignment(entities);

  // Pass 1: Exact match on {normalized_type}_{normalized_name} (handling duplicate type words)
  for (const ent of orderedEntities) {
    const normType = normalizeMatchSlug(ent?.entity_type);
    const normName = normalizeMatchSlug(ent?.name);
    const cleanName = stripTypeWordsFromNameSlug(normName, normType);

    const fullSlug = [normType, normName].filter(Boolean).join('_');
    const cleanFullSlug = [normType, cleanName].filter(Boolean).join('_');
    const cleanFileSlug = stripDuplicateTypeFromFileSlug(fileSlug, normType);

    if (
      (fullSlug && (fileSlug === fullSlug || cleanFileSlug === fullSlug)) ||
      (cleanFullSlug && (fileSlug === cleanFullSlug || cleanFileSlug === cleanFullSlug))
    ) {
      return { entity: ent, matchMethod: 'type_and_name' };
    }
  }

  // Pass 2: Extract chapter number for Setting & Plot Scene slots
  const chapterNumber = extractChapterNumberFromFilename(filename);
  if (chapterNumber !== null) {
    const tokens = new Set(fileSlug.split('_').filter(Boolean));
    const hasSetting = tokens.has('setting');
    const hasPlotOrScene =
      tokens.has('plot') ||
      tokens.has('scene') ||
      fileSlug.includes('plot_scene') ||
      fileSlug.includes('plotscene');

    let targetType = null;
    if (hasPlotOrScene && !hasSetting) {
      targetType = 'plot_scene';
    } else if (hasSetting && !hasPlotOrScene) {
      targetType = 'setting';
    } else if (hasPlotOrScene && hasSetting) {
      targetType = fileSlug.startsWith('plot') || fileSlug.startsWith('scene')
        ? 'plot_scene'
        : 'setting';
    }

    if (targetType) {
      const matchedChapterEntity = findChapterEntityByTypeAndNumber(
        orderedEntities,
        targetType,
        chapterNumber
      );
      if (matchedChapterEntity) {
        return { entity: matchedChapterEntity, matchMethod: 'chapter_slot' };
      }
    }
  }

  // Pass 3: Fallback exact match on {normalized_name}
  for (const ent of orderedEntities) {
    const normName = normalizeMatchSlug(ent?.name);
    if (normName && fileSlug === normName) {
      return { entity: ent, matchMethod: 'name' };
    }
  }

  // Pass 4: Fallback match if entity id is present in the filename
  for (const ent of orderedEntities) {
    const idRaw = String(ent?.id ?? '').trim().toLowerCase();
    const idSlug = normalizeMatchSlug(idRaw);
    if (!idRaw && !idSlug) continue;

    if (rawStemLower === idRaw || (idSlug && fileSlug === idSlug)) {
      return { entity: ent, matchMethod: 'id' };
    }

    if (idRaw.length >= 8 && rawStemLower.includes(idRaw)) {
      return { entity: ent, matchMethod: 'id' };
    }

    if (idSlug.length >= 8 && fileSlug.includes(idSlug)) {
      return { entity: ent, matchMethod: 'id' };
    }

    if (idSlug) {
      const tokenPattern = new RegExp(`(?:^|_)${escapeRegExp(idSlug)}(?:$|_)`);
      if (tokenPattern.test(fileSlug)) {
        return { entity: ent, matchMethod: 'id' };
      }
    }
  }

  return { entity: null, matchMethod: null };
}

export function isEntityLocked(entity) {
  return Boolean(entity?.metadata_json?.imageLocked);
}

export function entityHasImage(entity) {
  if (!entity) return false;
  const rawUrl = entity.image_url ?? entity.imageUrl ?? '';
  return String(rawUrl).trim().length > 0;
}

export function getEntitySlotProtection(entity) {
  if (!entity) {
    return {
      isLocked: false,
      hasExistingImage: false,
      defaultIncluded: false,
      canToggle: false,
      protectionStatus: 'unmatched',
    };
  }
  if (isEntityLocked(entity)) {
    return {
      isLocked: true,
      hasExistingImage: entityHasImage(entity),
      defaultIncluded: false,
      canToggle: false,
      protectionStatus: 'locked',
    };
  }
  if (entityHasImage(entity)) {
    return {
      isLocked: false,
      hasExistingImage: true,
      defaultIncluded: false,
      canToggle: true,
      protectionStatus: 'has_image',
    };
  }
  return {
    isLocked: false,
    hasExistingImage: false,
    defaultIncluded: true,
    canToggle: true,
    protectionStatus: 'empty',
  };
}

export function matchFilesToEntities(files = [], entities = []) {
  return Array.from(files || []).map((file, index) => {
    const supported = isSupportedImageUploadFile(file);
    const { entity, matchMethod } = matchFilenameToEntity(file?.name || '', entities);
    const matchedEntityId = entity?.id ? String(entity.id) : '';
    const protection = getEntitySlotProtection(entity);

    return {
      key: `${file?.name || 'file'}-${file?.size || 0}-${file?.lastModified || index}-${index}`,
      file,
      filename: String(file?.name || ''),
      supported,
      matchedEntityId,
      autoMatchedEntityId: matchedEntityId,
      matchMethod,
      included: Boolean(supported && protection.defaultIncluded),
    };
  });
}
