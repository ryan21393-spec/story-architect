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

/**
 * Matches an uploaded image filename against a book's entities:
 * 1. Exact match on `{normalized_type}_{normalized_name}`
 * 2. Exact match on `{normalized_name}`
 * 3. Entity `id` present in the filename
 */
export function matchFilenameToEntity(filename, entities = []) {
  const rawStem = stripFileExtension(filename);
  const rawStemLower = rawStem.trim().toLowerCase();
  const fileSlug = normalizeMatchSlug(rawStem);

  if ((!fileSlug && !rawStemLower) || !Array.isArray(entities) || entities.length === 0) {
    return { entity: null, matchMethod: null };
  }

  const orderedEntities = sortEntitiesForAssignment(entities);

  // Pass 1: Exact match on {normalized_type}_{normalized_name}
  for (const ent of orderedEntities) {
    const normType = normalizeMatchSlug(ent?.entity_type);
    const normName = normalizeMatchSlug(ent?.name);
    const fullSlug = [normType, normName].filter(Boolean).join('_');
    if (fullSlug && fileSlug === fullSlug) {
      return { entity: ent, matchMethod: 'type_and_name' };
    }
  }

  // Pass 2: Fallback exact match on {normalized_name}
  for (const ent of orderedEntities) {
    const normName = normalizeMatchSlug(ent?.name);
    if (normName && fileSlug === normName) {
      return { entity: ent, matchMethod: 'name' };
    }
  }

  // Pass 3: Fallback match if entity id is present in the filename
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

export function matchFilesToEntities(files = [], entities = []) {
  return Array.from(files || []).map((file, index) => {
    const { entity, matchMethod } = matchFilenameToEntity(file?.name || '', entities);
    const matchedEntityId = entity?.id ? String(entity.id) : '';
    return {
      key: `${file?.name || 'file'}-${file?.size || 0}-${file?.lastModified || index}-${index}`,
      file,
      filename: String(file?.name || ''),
      supported: isSupportedImageUploadFile(file),
      matchedEntityId,
      autoMatchedEntityId: matchedEntityId,
      matchMethod,
    };
  });
}
