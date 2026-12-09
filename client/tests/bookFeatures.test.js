import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAchievementClassModifier,
  isDungeonCrawlerCarlBook,
} from '../src/utils/bookFeatures.js';

test('isDungeonCrawlerCarlBook detects DCC series books and rejects other novels', () => {
  assert.equal(isDungeonCrawlerCarlBook({ title: 'Dungeon Crawler Carl', author: '' }), true);
  assert.equal(
    isDungeonCrawlerCarlBook({ title: "The Butcher's Masquerade", author: 'Matt Dinniman' }),
    true
  );
  assert.equal(isDungeonCrawlerCarlBook({ title: 'Book 7', author: 'Matt Dinniman' }), true);
  assert.equal(isDungeonCrawlerCarlBook({ title: 'Jurassic Park', author: 'Michael Crichton' }), false);
  assert.equal(isDungeonCrawlerCarlBook({ title: 'Romance of the Three Kingdoms', author: 'Luo Guanzhong' }), false);
});

test('getAchievementClassModifier maps tier names to CSS badge classes', () => {
  assert.equal(getAchievementClassModifier('Silver'), 'tier-silver');
  assert.equal(getAchievementClassModifier('Legendary'), 'tier-legendary');
  assert.equal(getAchievementClassModifier('Bronze'), 'tier-bronze');
  assert.equal(getAchievementClassModifier('Gold'), 'tier-gold');
  assert.equal(getAchievementClassModifier('Platinum'), 'tier-platinum');
  assert.equal(getAchievementClassModifier('Celestial'), 'tier-celestial');
  assert.equal(getAchievementClassModifier('Cursed'), 'tier-cursed');
  assert.equal(getAchievementClassModifier('Quest'), 'tier-standard');
});
