export const IMAGE_GEN_PASSWORD_STORAGE_KEY = 'story_architect_image_gen_password';

export const STYLE_TAGS =
  'Fine editorial book illustration, painterly gouache and warm oil texture, cinematic chiaroscuro lighting, rich archival color palette, museum-grade detail, strictly no text, no letters, no labels, no watermarks.';

export const PORTRAIT_COMPOSITION_TAG =
  'Compose as a well-framed bust or waist-up portrait with generous headroom above the character’s head, hair, or headwear so the entire face and top of the head fit comfortably inside the frame.';

export function getStoredImageGenPassword() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return String(window.sessionStorage.getItem(IMAGE_GEN_PASSWORD_STORAGE_KEY) || '');
    }
  } catch {
    // Ignore sessionStorage errors in restricted/non-browser environments
  }
  return '';
}

export function setStoredImageGenPassword(password) {
  const clean = String(password || '');
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (clean) {
        window.sessionStorage.setItem(IMAGE_GEN_PASSWORD_STORAGE_KEY, clean);
      } else {
        window.sessionStorage.removeItem(IMAGE_GEN_PASSWORD_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function extractEntityDescription(entity) {
  if (!entity) return '';
  const meta = entity.metadata_json && typeof entity.metadata_json === 'object' ? entity.metadata_json : {};

  const primaryText = [
    meta.latestSynopsis,
    meta.significance,
    meta.functionAndSignificance,
    meta.descriptionAndReward,
    meta.centralConflict,
    meta.backdrop,
    meta.chapterSummary,
    entity.current_description,
  ]
    .map((val) => String(val || '').trim())
    .find(Boolean);

  const traits = Array.isArray(meta.traits)
    ? meta.traits
        .map((t) => (typeof t === 'string' ? t : t?.trait || t?.label || ''))
        .map((t) => String(t || '').trim())
        .filter(Boolean)
    : [];

  const parts = [];
  if (primaryText) parts.push(primaryText);
  if (traits.length > 0) parts.push(`Traits: ${traits.join(', ')}.`);
  return parts.join(' ');
}

export function buildFullImagePrompt({
  entity,
  name,
  entityType,
  visualPrompt,
  description,
} = {}) {
  const subjectName = String(name || entity?.name || '').trim();
  const resolvedType = String(entityType || entity?.entity_type || 'setting').trim();
  const isPortrait = resolvedType === 'character' || resolvedType === 'character_variant';
  const rawPrompt = String(visualPrompt || entity?.visual_prompt || '').trim();
  const resolvedDescription = String(description || extractEntityDescription(entity) || '').trim();

  const parts = [];
  if (subjectName) {
    parts.push(`Subject: ${subjectName}.`);
  }
  if (
    resolvedDescription &&
    (!rawPrompt || !rawPrompt.toLowerCase().includes(resolvedDescription.toLowerCase()))
  ) {
    parts.push(`Description: ${resolvedDescription}`);
  }
  if (rawPrompt) {
    parts.push(rawPrompt);
  }
  if (isPortrait) {
    parts.push(PORTRAIT_COMPOSITION_TAG);
  }
  parts.push(`Style: ${STYLE_TAGS}`);

  return parts.filter(Boolean).join(' ');
}

export function isEntityMissingImage(entity) {
  if (!entity) return false;
  const rawUrl = entity.image_url ?? entity.imageUrl ?? '';
  return String(rawUrl).trim().length === 0;
}

export function formatExportEntityName(entity) {
  const rawName = String(entity?.name || '').trim();
  const typeKey = String(entity?.entity_type || '').trim().toLowerCase();

  if (typeKey === 'setting' || typeKey === 'plot_scene') {
    const typeWordsPattern =
      typeKey === 'setting'
        ? /(?:^|[\s_-]+)setting(?:$|[\s_-]+)/gi
        : /(?:^|[\s_-]+)(?:plot[\s_-]*scene|plot|scene)(?:$|[\s_-]+)/gi;

    let stripped = rawName;
    let prev;
    do {
      prev = stripped;
      stripped = stripped.replace(typeWordsPattern, ' ').trim();
    } while (stripped !== prev);

    const slug = stripped
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (slug) return slug;

    const chNum = Number(entity?.metadata_json?.chapterNumber || entity?.first_chapter_number);
    if (Number.isFinite(chNum) && chNum > 0) {
      return `chapter_${chNum}`;
    }
  }

  if (rawName && typeKey) {
    const escapedType = typeKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleanOther = rawName
      .replace(new RegExp(`^${escapedType}[\\s_:-]+`, 'i'), '')
      .replace(new RegExp(`[\\s_-]+${escapedType}$`, 'i'), '')
      .trim();
    if (cleanOther) return cleanOther;
  }

  return rawName;
}

export function buildBatchImagePromptsExport(
  entities = [],
  { onlyMissingImages = true } = {}
) {
  const list = Array.isArray(entities) ? entities : [];
  const filtered = onlyMissingImages
    ? list.filter((entity) => isEntityMissingImage(entity))
    : list;

  return filtered.map((entity) => ({
    id: entity.id,
    type: entity.entity_type,
    name: formatExportEntityName(entity),
    prompt: buildFullImagePrompt({ entity }),
  }));
}

function slugifyFilename(title) {
  const clean = String(title || 'story-architect')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'story-architect';
}

export function downloadBookImagePromptsJson({
  bookTitle,
  entities,
  onlyMissingImages = true,
}) {
  const items = buildBatchImagePromptsExport(entities, { onlyMissingImages });
  const suffix = onlyMissingImages ? 'missing-image-prompts.json' : 'all-image-prompts.json';
  const filename = `${slugifyFilename(bookTitle)}-${suffix}`;

  if (items.length === 0) {
    return { count: 0, filename, items, onlyMissingImages, skippedDownload: true };
  }

  const jsonText = JSON.stringify(items, null, 2);

  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { count: items.length, filename, items, onlyMissingImages, skippedDownload: false };
}
