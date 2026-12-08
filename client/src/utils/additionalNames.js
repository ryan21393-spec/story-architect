function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isTitleEntry(entry) {
  if (typeof entry?.isTitleOrRank === 'boolean') {
    return entry.isTitleOrRank;
  }
  const nameType = String(entry?.nameType || '').trim();
  if (!nameType) return false;

  if (
    /courtesy|milk|baby|pet|childhood|sobriquet|art name|pen name|former\s*\/\s*original\s*name|original name|given name|alias\s*\/\s*nickname|nickname/i.test(
      nameType
    )
  ) {
    return false;
  }

  return /title|rank|office|position|post|station|lordship|noble|royal|military/i.test(nameType);
}

/**
 * Merges chapter-level additionalNames with prior entity metadata (strictly bounded
 * to <= viewChapterNumber), sorts titles chronologically by when they were held/awarded,
 * tags titles as 'former' or 'current' for that chapter's point in time, and guarantees
 * the current rank/title is listed last.
 */
export function buildChapterAdditionalNames({
  baseAdditionalNames = [],
  chapterAdditionalNames = [],
  viewChapterNumber,
}) {
  const targetChapter = Number(viewChapterNumber);
  const hasTargetChapter = Number.isFinite(targetChapter) && targetChapter > 0;
  const byKey = new Map();

  for (let i = 0; i < (baseAdditionalNames || []).length; i += 1) {
    const entry = baseAdditionalNames[i];
    const name = String(entry?.name || '').trim();
    const key = normalizeKey(name);
    if (!key) continue;

    const fc = Number(entry?.firstChapterNumber);
    if (!Number.isFinite(fc) || fc <= 0) continue;
    if (hasTargetChapter && fc > targetChapter) continue;

    byKey.set(key, {
      ...entry,
      name,
      firstChapterNumber: fc,
      chronologicalOrder: Number.isFinite(Number(entry?.chronologicalOrder))
        ? Number(entry.chronologicalOrder)
        : i,
    });
  }

  for (let i = 0; i < (chapterAdditionalNames || []).length; i += 1) {
    const entry = chapterAdditionalNames[i];
    const name = String(entry?.name || '').trim();
    const key = normalizeKey(name);
    if (!key) continue;

    const prev = byKey.get(key);
    const explicitFc = Number(entry?.firstChapterNumber);
    const fc =
      prev?.firstChapterNumber ||
      (Number.isFinite(explicitFc) && explicitFc > 0 ? explicitFc : hasTargetChapter ? targetChapter : 1);

    if (hasTargetChapter && fc > targetChapter) continue;

    const explicitFormerFc = Number(entry?.formerFromChapter);
    const incomingFormerFc = Number.isFinite(explicitFormerFc) && explicitFormerFc > 0
      ? explicitFormerFc
      : String(entry?.titleStatusInChapter || '').toLowerCase() === 'former' && hasTargetChapter
        ? targetChapter
        : undefined;

    const formerFromChapter =
      prev?.formerFromChapter && incomingFormerFc
        ? Math.min(prev.formerFromChapter, incomingFormerFc)
        : prev?.formerFromChapter ?? incomingFormerFc;

    byKey.set(key, {
      ...prev,
      ...entry,
      name: prev?.name || name,
      nameType: entry?.nameType || prev?.nameType || 'Alias',
      etymologyAndMeaning: entry?.etymologyAndMeaning || prev?.etymologyAndMeaning || '',
      isTitleOrRank:
        typeof prev?.isTitleOrRank === 'boolean'
          ? prev.isTitleOrRank
          : entry?.isTitleOrRank,
      firstChapterNumber: fc,
      chronologicalOrder: Number.isFinite(Number(prev?.chronologicalOrder))
        ? Number(prev.chronologicalOrder)
        : Number.isFinite(Number(entry?.chronologicalOrder))
          ? Number(entry.chronologicalOrder)
          : i,
      ...(formerFromChapter ? { formerFromChapter } : {}),
    });
  }

  return formatAdditionalNamesForChapter(Array.from(byKey.values()), viewChapterNumber);
}

/**
 * Formats and tags a list of additionalNames for a specific point-in-time chapter
 * (or the latest chapter in the book when viewChapterNumber is null/undefined).
 */
export function formatAdditionalNamesForChapter(entries = [], viewChapterNumber = null) {
  const targetChapter =
    viewChapterNumber == null ? null : Number(viewChapterNumber);
  const hasTarget = targetChapter != null && Number.isFinite(targetChapter) && targetChapter > 0;

  const nonTitles = [];
  const rawTitles = [];

  (entries || []).forEach((entry, idx) => {
    const name = String(entry?.name || '').trim();
    if (!name) return;
    const fc = Number(entry?.firstChapterNumber);
    if (hasTarget && Number.isFinite(fc) && fc > targetChapter) {
      return;
    }

    const normalized = {
      ...entry,
      name,
      firstChapterNumber: Number.isFinite(fc) && fc > 0 ? fc : 1,
      chronologicalOrder: Number.isFinite(Number(entry?.chronologicalOrder))
        ? Number(entry.chronologicalOrder)
        : idx,
    };

    if (isTitleEntry(normalized)) {
      const formerFc = Number(normalized.formerFromChapter);
      const isMarkedFormer =
        (Number.isFinite(formerFc) && (!hasTarget || formerFc <= targetChapter)) ||
        (!Number.isFinite(formerFc) &&
          String(normalized.titleStatusInChapter || '').toLowerCase() === 'former' &&
          (!hasTarget || normalized.firstChapterNumber <= targetChapter));

      rawTitles.push({
        ...normalized,
        _isMarkedFormer: isMarkedFormer,
      });
    } else {
      nonTitles.push({
        ...normalized,
        titleStatus: null,
      });
    }
  });

  nonTitles.sort(
    (a, b) =>
      a.firstChapterNumber - b.firstChapterNumber ||
      a.chronologicalOrder - b.chronologicalOrder
  );

  // Chronological order by when held/awarded; within the same chapter, former titles precede current
  rawTitles.sort(
    (a, b) =>
      a.firstChapterNumber - b.firstChapterNumber ||
      Number(b._isMarkedFormer) - Number(a._isMarkedFormer) ||
      a.chronologicalOrder - b.chronologicalOrder
  );

  let lastActiveIndex = -1;
  for (let i = rawTitles.length - 1; i >= 0; i -= 1) {
    if (!rawTitles[i]._isMarkedFormer) {
      lastActiveIndex = i;
      break;
    }
  }

  const taggedTitles = rawTitles.map((item, idx) => {
    const { _isMarkedFormer, ...rest } = item;
    const titleStatus =
      _isMarkedFormer || idx !== lastActiveIndex ? 'former' : 'current';
    return {
      ...rest,
      titleStatus,
    };
  });

  // Ensure any 'former' titles precede the 'current' title so current is always last
  taggedTitles.sort((a, b) => {
    if (a.titleStatus !== b.titleStatus) {
      return a.titleStatus === 'former' ? -1 : 1;
    }
    return (
      a.firstChapterNumber - b.firstChapterNumber ||
      a.chronologicalOrder - b.chronologicalOrder
    );
  });

  return [...nonTitles, ...taggedTitles];
}
