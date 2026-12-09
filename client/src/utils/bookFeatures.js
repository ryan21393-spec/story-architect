/**
 * Identifies whether a book belongs to Matt Dinniman's Dungeon Crawler Carl series.
 * Used to enable series-specific features (such as chapter Achievements tracking)
 * without altering the UI or schema behavior for other books.
 */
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

/**
 * Maps an achievement tier/class label (Bronze, Silver, Gold, Platinum, Legendary, Celestial, etc.)
 * to a CSS modifier class for styled visual badges.
 */
export function getAchievementClassModifier(achievementClass) {
  const normalized = String(achievementClass || '').trim().toLowerCase();
  if (/celestial|divine|mythic|god/.test(normalized)) return 'tier-celestial';
  if (/legendary|exotic|epic/.test(normalized)) return 'tier-legendary';
  if (/platinum|diamond/.test(normalized)) return 'tier-platinum';
  if (/gold/.test(normalized)) return 'tier-gold';
  if (/silver/.test(normalized)) return 'tier-silver';
  if (/bronze|iron|copper/.test(normalized)) return 'tier-bronze';
  if (/cursed|infernal|void|black/.test(normalized)) return 'tier-cursed';
  return 'tier-standard';
}
