import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRollingStateFromChapters,
  DEFAULT_ROLLING_STATE,
  isDungeonCrawlerCarlBook,
  reconcileChapterAnalysis,
  sanitizeRollingState,
} from '../services/rollingState.js';

test('sanitizeRollingState always guarantees Main Plot first and deduplicates entries', () => {
  const sanitized = sanitizeRollingState({
    seenCharacters: ['Elizabeth Bennet', 'elizabeth bennet ', 'Mr. Darcy'],
    runningThemes: ['Pride', 'PRIDE', 'Class'],
    establishedLocations: ['Longbourn'],
    establishedItems: ['Letter'],
    subplotColumns: ['Wickham Intrigue', 'Main Plot', 'wickham intrigue'],
  });

  assert.deepEqual(sanitized.seenCharacters, ['Elizabeth Bennet', 'Mr. Darcy']);
  assert.deepEqual(sanitized.runningThemes, ['Pride', 'Class']);
  assert.deepEqual(sanitized.subplotColumns, ['Main Plot', 'Wickham Intrigue']);
});

test('reconcileChapterAnalysis deterministically sets isNew only on first appearance and preserves canonical names', () => {
  // Chapter 1 analysis
  const ch1 = reconcileChapterAnalysis({
    previousRollingState: DEFAULT_ROLLING_STATE,
    existingEntities: [],
    chapterNumber: 1,
    chapterTitle: 'The Arrival at Netherfield',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'News reaches Longbourn that Netherfield Park is let.',
        timePeriod: 'Early 19th century autumn',
        atmosphere: 'Witty domestic anticipation',
        backdrop: 'The Bennet parlor at Longbourn',
        visualPrompt: 'Regency English drawing room with morning light',
      },
      plotAndConflict: {
        keyEvents: ['Mrs. Bennet announces Mr. Bingley has rented Netherfield.'],
        centralConflict: 'Mrs. Bennet presses Mr. Bennet to visit the wealthy newcomer.',
        visualPrompt: 'Animated parlor debate over tea',
      },
      characters: [
        {
          canonicalName: 'Elizabeth Bennet',
          isNew: false, // Even if model makes a mistake, Ch1 must be isNew=true
          nameEtymologyAndMeaning: 'Hebrew Elisheba, meaning God is my oath.',
          traitsAndCharacteristics: ['Perceptive', 'Witty'],
          chapterSynopsis: 'Mentioned as her father’s favorite.',
          visualPrompt: 'Regency young woman with dark sparkling eyes',
        },
        {
          canonicalName: 'Mr. Bennet',
          isNew: true,
          nameEtymologyAndMeaning: 'Latin Benedictus, meaning blessed.',
          traitsAndCharacteristics: ['Sardonic', 'Detached'],
          chapterSynopsis: 'Teases his wife while concealing his plan to visit Bingley.',
          visualPrompt: 'Scholarly Regency gentleman in armchair',
        },
      ],
      importantLocations: [
        {
          name: 'Longbourn',
          significance: 'The entailed Bennet family estate.',
          visualPrompt: 'Modest Georgian country manor in Hertfordshire',
        },
      ],
      importantItems: [
        {
          name: 'Letter of Introduction',
          significance: 'Social currency required for gentry visits.',
          functionAndSignificance: 'Enables formal acquaintance with Netherfield.',
          visualPrompt: 'Wax-sealed Regency cream parchment envelope',
        },
      ],
      runningThemes: [
        {
          theme: 'Marriage & Economic Security',
          chapterDevelopment: 'Establishes the urgency of marrying off five daughters.',
        },
      ],
      plotGridUpdates: [
        {
          plotColumnName: 'Main Plot',
          isMainPlot: true,
          summary: 'Bingley arrives at Netherfield, setting the marriage plot in motion.',
        },
        {
          plotColumnName: 'Bennet Family Finances',
          isMainPlot: false,
          summary: 'The pressure of the estate entailment drives Mrs. Bennet’s anxiety.',
        },
      ],
    },
  });

  assert.equal(ch1.normalizedAnalysis.characters[0].isNew, true);
  assert.equal(ch1.normalizedAnalysis.characters[1].isNew, true);
  assert.deepEqual(ch1.nextRollingState.seenCharacters, ['Elizabeth Bennet', 'Mr. Bennet']);
  assert.deepEqual(ch1.nextRollingState.subplotColumns, ['Main Plot', 'Bennet Family Finances']);

  // Simulate DB entity rows saved from Ch1 (with an existing portrait on Elizabeth)
  const dbEntitiesAfterCh1 = ch1.entityUpserts.map((ent, idx) => ({
    id: `ent-${idx}`,
    ...ent,
    image_url: ent.name === 'Elizabeth Bennet' ? 'https://cdn.example/elizabeth.webp' : null,
    is_custom_image: ent.name === 'Elizabeth Bennet',
  }));

  // Chapter 2 analysis: Elizabeth reappears with slightly altered casing and erroneous isNew: true
  const ch2 = reconcileChapterAnalysis({
    previousRollingState: ch1.nextRollingState,
    existingEntities: dbEntitiesAfterCh1,
    chapterNumber: 2,
    chapterTitle: 'The Meryton Assembly',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'The family attends the assembly ball.',
        timePeriod: 'Evening',
        atmosphere: 'Festive yet socially charged',
        backdrop: 'Meryton Assembly Rooms',
        visualPrompt: 'Candlelit Regency ballroom',
      },
      plotAndConflict: {
        keyEvents: ['Darcy slights Elizabeth at the ball.'],
        centralConflict: 'First impressions sow mutual prejudice.',
        visualPrompt: 'Ballroom glance across dancers',
      },
      characters: [
        {
          canonicalName: 'elizabeth bennet',
          isNew: true, // Model error: should be corrected to false!
          nameEtymologyAndMeaning: 'Hebrew Elisheba.',
          traitsAndCharacteristics: ['Resilient', 'Amused'],
          chapterSynopsis: 'Overhears Darcy’s slight and laughs it off.',
          visualPrompt: 'Different prompt that should not overwrite debut prompt',
        },
        {
          canonicalName: 'Fitzwilliam Darcy',
          isNew: true,
          nameEtymologyAndMeaning: 'Norman French d’Arcy, meaning from Arcy.',
          traitsAndCharacteristics: ['Proud', 'Reserved'],
          chapterSynopsis: 'Refuses to dance with Elizabeth.',
          visualPrompt: 'Tall severe Regency gentleman in dark coat',
        },
      ],
      importantLocations: [
        {
          name: 'longbourn',
          significance: 'The family returns here after the ball.',
          visualPrompt: 'Longbourn at night',
        },
      ],
      importantItems: [],
      runningThemes: [
        {
          theme: 'Pride & First Impressions',
          chapterDevelopment: 'Darcy’s hauteur crystallizes Elizabeth’s prejudice.',
        },
      ],
      plotGridUpdates: [
        {
          plotColumnName: 'Main Plot',
          isMainPlot: true,
          summary: 'Darcy insults Elizabeth, cementing their initial antagonism.',
        },
      ],
    },
  });

  const elizabethCh2 = ch2.normalizedAnalysis.characters.find(
    (c) => c.canonicalName === 'Elizabeth Bennet'
  );
  const darcyCh2 = ch2.normalizedAnalysis.characters.find(
    (c) => c.canonicalName === 'Fitzwilliam Darcy'
  );

  assert.ok(elizabethCh2, 'Elizabeth canonical casing should be preserved');
  assert.equal(elizabethCh2.isNew, false, 'Returning character MUST have isNew=false');
  assert.equal(darcyCh2.isNew, true, 'First-appearance character MUST have isNew=true');

  const elizabethUpsert = ch2.entityUpserts.find(
    (e) => e.entity_type === 'character' && e.name === 'Elizabeth Bennet'
  );
  assert.equal(elizabethUpsert.first_chapter_number, 1);
  assert.deepEqual(elizabethUpsert.metadata_json.appearances, [1, 2]);
  assert.equal(elizabethUpsert.preserveImage, true);
  assert.equal(
    elizabethUpsert.visual_prompt,
    'Regency young woman with dark sparkling eyes',
    'Established character visual prompt should be preserved on return'
  );
});

test('reconcileChapterAnalysis tracks additionalNames (courtesy & milk names) and resolves returning aliases without duplicating characters', () => {
  const ch1 = reconcileChapterAnalysis({
    previousRollingState: DEFAULT_ROLLING_STATE,
    existingEntities: [],
    chapterNumber: 1,
    chapterTitle: 'The Peach Garden Oath',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Three heroes swear brotherhood.',
        timePeriod: 'Late Han Dynasty',
        atmosphere: 'Heroic',
        backdrop: 'Peach orchard',
        visualPrompt: 'Blossoming peach orchard',
      },
      plotAndConflict: {
        keyEvents: ['Liu Bei meets Guan Yu and Zhang Fei.'],
        centralConflict: 'Yellow Turban rebellion threatens the Han.',
        visualPrompt: 'Three heroes lighting incense',
      },
      characters: [
        {
          canonicalName: 'Liu Bei',
          isNew: true,
          nameEtymologyAndMeaning: 'Liu (劉, battle-axe/imperial Han surname); Bei (備, prepared/complete).',
          additionalNames: [
            {
              name: 'Xuande',
              nameType: 'Courtesy Name (字)',
              etymologyAndMeaning: 'Xuan (玄, profound/mysterious) + De (德, virtue): profound moral virtue.',
            },
          ],
          traitsAndCharacteristics: ['Benevolent', 'Ambitious'],
          chapterSynopsis: 'Swears the Peach Garden Oath.',
          visualPrompt: 'Han nobleman in green silk robe',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  assert.equal(ch1.nextRollingState.characterAliases.Xuande, 'Liu Bei');
  assert.equal(ch1.normalizedAnalysis.characters[0].additionalNames.length, 1);

  const dbEntities = ch1.entityUpserts.map((ent, idx) => ({ id: `e-${idx}`, ...ent }));

  // Chapter 2 refers to Liu Bei solely by his courtesy name "Xuande" and adds a nickname/alias
  const ch2 = reconcileChapterAnalysis({
    previousRollingState: ch1.nextRollingState,
    existingEntities: dbEntities,
    chapterNumber: 2,
    chapterTitle: 'Campaign Against the Rebels',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Xuande leads volunteer troops.',
        timePeriod: 'Han Dynasty',
        atmosphere: 'Martial',
        backdrop: 'Northern plain',
        visualPrompt: 'Han militia camp',
      },
      plotAndConflict: {
        keyEvents: ['Xuande relieves Qingzhou.'],
        centralConflict: 'Outnumbered volunteers face rebel forces.',
        visualPrompt: 'Mounted commander directing banners',
      },
      characters: [
        {
          canonicalName: 'Xuande',
          isNew: true, // Should be resolved to Liu Bei and corrected to false!
          nameEtymologyAndMeaning: 'Profound virtue.',
          additionalNames: [
            {
              name: 'Imperial Uncle Liu',
              nameType: 'Title / Epithet',
              etymologyAndMeaning: 'Honors his descent from the Han imperial clan.',
            },
          ],
          traitsAndCharacteristics: ['Strategic'],
          chapterSynopsis: 'Commands the defense of Qingzhou.',
          visualPrompt: 'Commander on horseback',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  assert.equal(ch2.normalizedAnalysis.characters.length, 1);
  assert.equal(ch2.normalizedAnalysis.characters[0].canonicalName, 'Liu Bei');
  assert.equal(ch2.normalizedAnalysis.characters[0].isNew, false);

  const liuBeiEntity = ch2.entityUpserts.find(
    (e) => e.entity_type === 'character' && e.name === 'Liu Bei'
  );
  assert.equal(liuBeiEntity.metadata_json.additionalNames.length, 2);
  assert.equal(liuBeiEntity.metadata_json.additionalNames[0].name, 'Xuande');
  assert.equal(liuBeiEntity.metadata_json.additionalNames[1].name, 'Imperial Uncle Liu');
  assert.equal(ch2.nextRollingState.characterAliases['Imperial Uncle Liu'], 'Liu Bei');
});

test('reconcileChapterAnalysis enforces point-in-time titles and creates character_variant on visual transformation', () => {
  // Suppose Xiahou Dun debuted in Ch. 1 (both eyes intact) and loses an eye in Ch. 18,
  // while Cao Cao had "Prime Minister" recorded in Ch. 14 and we re-analyze Ch. 4.
  const existingCaoCao = {
    id: 'ent-caocao',
    entity_type: 'character',
    name: 'Cao Cao',
    first_chapter_number: 1,
    visual_prompt: 'Young Han cavalry captain without imperial regalia',
    image_url: 'https://cdn.example/caocao-ch1.webp',
    metadata_json: {
      nameEtymologyAndMeaning: 'Cao Mengde.',
      additionalNames: [
        {
          name: 'Mengde',
          nameType: 'Courtesy Name (字)',
          etymologyAndMeaning: 'Virtuous excellence.',
          firstChapterNumber: 1,
        },
        {
          name: 'Prime Minister',
          nameType: 'Title / Office',
          etymologyAndMeaning: 'Imperial chancellor.',
          firstChapterNumber: 14,
        },
      ],
      traits: ['Shrewd'],
      appearances: [1, 14],
    },
  };

  const ch4Reanalysis = reconcileChapterAnalysis({
    previousRollingState: DEFAULT_ROLLING_STATE,
    existingEntities: [existingCaoCao],
    chapterNumber: 4,
    chapterTitle: 'Chapter 4',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Cao Cao flees the capital.',
        timePeriod: 'Late Han',
        atmosphere: 'Tense',
        backdrop: 'Country road',
        visualPrompt: 'Dusty road',
      },
      plotAndConflict: {
        keyEvents: ['Cao Cao escapes Dong Zhuo.'],
        centralConflict: 'Survival',
        visualPrompt: 'Mounted fugitive',
      },
      characters: [
        {
          canonicalName: 'Cao Cao',
          isNew: false,
          nameEtymologyAndMeaning: 'Cao Mengde.',
          additionalNames: [],
          traitsAndCharacteristics: ['Calculating'],
          chapterSynopsis: 'Flees Luoyang.',
          hasVisualTransformation: false,
          visualTransformationReason: '',
          visualPrompt: 'Young Han officer in travel cloak',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  // Ch. 4 character card MUST include Mengde (Ch. 1 <= 4) and MUST EXCLUDE Prime Minister (Ch. 14 > 4)
  const ch4Names = ch4Reanalysis.normalizedAnalysis.characters[0].additionalNames.map((a) => a.name);
  assert.deepEqual(ch4Names, ['Mengde']);

  // Now test Xiahou Dun transforming in Ch. 18
  const existingXiahou = {
    id: 'ent-xiahou',
    entity_type: 'character',
    name: 'Xiahou Dun',
    first_chapter_number: 5,
    visual_prompt: 'Fierce Han general with both eyes intact',
    image_url: 'https://cdn.example/xiahou-ch5.webp',
    metadata_json: { appearances: [5], additionalNames: [] },
  };

  const ch18 = reconcileChapterAnalysis({
    previousRollingState: { ...DEFAULT_ROLLING_STATE, seenCharacters: ['Xiahou Dun'] },
    existingEntities: [existingXiahou],
    chapterNumber: 18,
    chapterTitle: 'Chapter 18',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Battle at Xiapi.',
        timePeriod: 'Han',
        atmosphere: 'Fierce',
        backdrop: 'Battlefield',
        visualPrompt: 'Battlefield',
      },
      plotAndConflict: {
        keyEvents: ['Xiahou Dun takes an arrow to the eye.'],
        centralConflict: 'Siege battle',
        visualPrompt: 'Battle clash',
      },
      characters: [
        {
          canonicalName: 'Xiahou Dun',
          isNew: false,
          nameEtymologyAndMeaning: 'Xiahou Dun.',
          additionalNames: [],
          traitsAndCharacteristics: ['Ferocious'],
          chapterSynopsis: 'Loses left eye to an arrow and swallows it.',
          hasVisualTransformation: true,
          visualTransformationReason: 'Struck in the left eye by an arrow; wears an eyepatch henceforth.',
          visualPrompt: 'Battle-hardened general wearing a black leather eyepatch over his left eye',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  const baseUpsert = ch18.entityUpserts.find(
    (e) => e.entity_type === 'character' && e.name === 'Xiahou Dun'
  );
  const variantUpsert = ch18.entityUpserts.find((e) => e.entity_type === 'character_variant');
  assert.equal(
    baseUpsert.visual_prompt,
    'Fierce Han general with both eyes intact',
    'Earlier chapters portrait prompt must remain untouched'
  );
  assert.ok(variantUpsert, 'Should emit character_variant for Ch. 18+');
  assert.equal(variantUpsert.first_chapter_number, 18);
  assert.equal(variantUpsert.metadata_json.parentCharacterName, 'Xiahou Dun');
  assert.ok(variantUpsert.visual_prompt.includes('eyepatch'));

  // buildRollingStateFromChapters strictly excludes later chapters when building prior state
  const priorOnly = buildRollingStateFromChapters([
    {
      chapter_number: 1,
      analysis_json: {
        characters: [
          { canonicalName: 'Cao Cao', additionalNames: [{ name: 'Mengde' }] },
        ],
        importantLocations: [],
        importantItems: [],
        runningThemes: [],
        plotGridUpdates: [],
      },
    },
  ]);
  assert.deepEqual(priorOnly.seenCharacters, ['Cao Cao']);
  assert.equal(priorOnly.characterAliases.Mengde, 'Cao Cao');
  assert.equal(priorOnly.characterAliases['Prime Minister'], undefined);
});

test('reconcileChapterAnalysis discards legacy undated additionalNames entries instead of defaulting to Chapter 1', () => {
  const legacyEntities = [
    {
      id: 'ent-cao-cao',
      entity_type: 'character',
      name: 'Cao Cao',
      first_chapter_number: 1,
      metadata_json: {
        additionalNames: [
          { name: 'Mengde', nameType: 'Courtesy Name', etymologyAndMeaning: 'Virtue', firstChapterNumber: 1 },
          { name: 'Prime Minister', nameType: 'Title', etymologyAndMeaning: 'Legacy undated title' },
        ],
      },
    },
  ];

  const reanalyzedCh3 = reconcileChapterAnalysis({
    previousRollingState: {
      seenCharacters: ['Cao Cao'],
      characterAliases: { Mengde: 'Cao Cao' },
      runningThemes: [],
      establishedLocations: [],
      establishedItems: [],
      subplotColumns: [],
    },
    existingEntities: legacyEntities,
    chapterNumber: 3,
    chapterTitle: 'The Assassination Plot',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Cao Cao flees the capital.',
        timePeriod: 'Late Han',
        atmosphere: 'Tense',
        backdrop: 'Luoyang',
        visualPrompt: 'Moonlit road outside Luoyang',
      },
      plotAndConflict: {
        keyEvents: ['Cao Cao flees Dong Zhuo.'],
        centralConflict: 'Failed assassination attempt.',
        visualPrompt: 'Rider galloping through mist',
      },
      characters: [
        {
          canonicalName: 'Cao Cao',
          isNew: false,
          nameEtymologyAndMeaning: 'Cao surname',
          additionalNames: [
            { name: 'Mengde', nameType: 'Courtesy Name', etymologyAndMeaning: 'Virtue' },
          ],
          traitsAndCharacteristics: ['Decisive'],
          chapterSynopsis: 'Escapes Luoyang after failing to slay Dong Zhuo.',
          visualPrompt: 'Young Han officer in travel cloak',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  const caoCaoUpsert = reanalyzedCh3.entityUpserts.find(
    (e) => e.entity_type === 'character' && e.name === 'Cao Cao'
  );
  assert.ok(caoCaoUpsert);
  const keptNames = caoCaoUpsert.metadata_json.additionalNames.map((n) => n.name);
  assert.deepEqual(keptNames, ['Mengde']);
  assert.equal(caoCaoUpsert.metadata_json.additionalNames[0].firstChapterNumber, 1);

  const normalizedNames = reanalyzedCh3.normalizedAnalysis.characters[0].additionalNames.map((n) => n.name);
  assert.deepEqual(normalizedNames, ['Mengde']);
});

test('reconcileChapterAnalysis preserves isTitleOrRank, chronologicalOrder, and formerFromChapter across chapters', () => {
  const ch1 = reconcileChapterAnalysis({
    previousRollingState: undefined,
    existingEntities: [],
    chapterNumber: 1,
    chapterTitle: 'The Beginning',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Hero holds a minor post.',
        timePeriod: 'Year 1',
        atmosphere: 'Calm',
        backdrop: 'Capital',
        visualPrompt: 'Capital gate',
      },
      plotAndConflict: {
        keyEvents: ['Appointed magistrate.'],
        centralConflict: 'Unrest.',
        visualPrompt: 'Gate guard',
      },
      characters: [
        {
          canonicalName: 'Liu Bei',
          isNew: true,
          nameEtymologyAndMeaning: 'Han descent',
          additionalNames: [
            { name: 'Xuande', nameType: 'Courtesy Name (字)', isTitleOrRank: false, titleStatusInChapter: '', etymologyAndMeaning: 'Virtue' },
            { name: 'Magistrate of Anxi', nameType: 'Title / Rank', isTitleOrRank: true, titleStatusInChapter: 'current', etymologyAndMeaning: 'Local post' },
          ],
          traitsAndCharacteristics: ['Righteous'],
          chapterSynopsis: 'Serves in Anxi.',
          visualPrompt: 'Young magistrate',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  const dbEntities = ch1.entityUpserts.map((ent, idx) => ({ id: `ent-${idx}`, ...ent }));

  const ch4 = reconcileChapterAnalysis({
    previousRollingState: ch1.nextRollingState,
    existingEntities: dbEntities,
    chapterNumber: 4,
    chapterTitle: 'Promotion',
    rawAnalysis: {
      summaryAndSetting: {
        chapterSummary: 'Hero resigns Anxi and becomes Governor.',
        timePeriod: 'Year 4',
        atmosphere: 'Triumphant',
        backdrop: 'Pingyuan',
        visualPrompt: 'Governor hall',
      },
      plotAndConflict: {
        keyEvents: ['Resigns Anxi, becomes Governor.'],
        centralConflict: 'Defense of the province.',
        visualPrompt: 'City walls',
      },
      characters: [
        {
          canonicalName: 'Liu Bei',
          isNew: false,
          nameEtymologyAndMeaning: 'Han descent',
          additionalNames: [
            { name: 'Magistrate of Anxi', nameType: 'Title / Rank', isTitleOrRank: true, titleStatusInChapter: 'former', etymologyAndMeaning: 'Local post' },
            { name: 'Governor of Yuzhou', nameType: 'Title / Rank', isTitleOrRank: true, titleStatusInChapter: 'current', etymologyAndMeaning: 'Provincial post' },
          ],
          traitsAndCharacteristics: ['Benevolent'],
          chapterSynopsis: 'Governs province.',
          visualPrompt: 'Provincial governor',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
  });

  const liuBeiUpsert = ch4.entityUpserts.find(
    (e) => e.entity_type === 'character' && e.name === 'Liu Bei'
  );
  assert.ok(liuBeiUpsert);
  const metaNames = liuBeiUpsert.metadata_json.additionalNames;
  assert.deepEqual(
    metaNames.map((n) => n.name),
    ['Xuande', 'Magistrate of Anxi', 'Governor of Yuzhou']
  );
  assert.equal(metaNames[0].isTitleOrRank, false);
  assert.equal(metaNames[1].isTitleOrRank, true);
  assert.equal(metaNames[1].firstChapterNumber, 1);
  assert.equal(metaNames[1].formerFromChapter, 4);
  assert.equal(metaNames[2].firstChapterNumber, 4);
  assert.equal(metaNames[2].formerFromChapter, undefined);
});

test('reconcileChapterAnalysis extracts achievements and achievement entities strictly for Dungeon Crawler Carl books', () => {
  assert.equal(isDungeonCrawlerCarlBook({ title: 'Dungeon Crawler Carl', author: '' }), true);
  assert.equal(isDungeonCrawlerCarlBook({ title: "Carl's Doomsday Scenario", author: 'Matt Dinniman' }), true);
  assert.equal(isDungeonCrawlerCarlBook({ title: 'Jurassic Park', author: 'Michael Crichton' }), false);

  const sampleRawAnalysis = {
    summaryAndSetting: {
      chapterSummary: 'Carl enters the dungeon.',
      timePeriod: 'Collapse Night',
      atmosphere: 'Chaotic',
      backdrop: 'Stairwell',
      visualPrompt: 'Glowing dungeon staircase',
    },
    plotAndConflict: {
      keyEvents: ['Carl defeats a goblin.'],
      centralConflict: 'Surviving the first floor.',
      visualPrompt: 'Crawler facing goblin',
    },
    characters: [
      {
        canonicalName: 'Carl',
        isNew: true,
        nameEtymologyAndMeaning: 'Free man.',
        additionalNames: [],
        traitsAndCharacteristics: ['Resourceful'],
        chapterSynopsis: 'Enters the World Dungeon with Princess Donut.',
        visualPrompt: 'Crawler in leather jacket and boxer shorts',
      },
    ],
    importantLocations: [],
    importantItems: [],
    achievements: [
      {
        name: 'New Achievement! War Criminal',
        recipient: 'Carl',
        achievementClass: 'Silver',
        descriptionAndReward: 'Killed multiple enemies with an improvised explosion. Reward: Silver Weapon Box.',
        visualPrompt: 'Silver heraldic crest depicting a fiery blast',
      },
    ],
    runningThemes: [],
    plotGridUpdates: [],
  };

  // DCC book includes achievements + emits achievement entity
  const dccResult = reconcileChapterAnalysis({
    previousRollingState: undefined,
    existingEntities: [],
    rawAnalysis: sampleRawAnalysis,
    chapterNumber: 1,
    chapterTitle: 'Chapter 1',
    bookTitle: 'Dungeon Crawler Carl',
    author: 'Matt Dinniman',
  });

  assert.equal(dccResult.normalizedAnalysis.achievements.length, 1);
  assert.equal(dccResult.normalizedAnalysis.achievements[0].name, 'War Criminal');
  assert.equal(dccResult.normalizedAnalysis.achievements[0].recipient, 'Carl');
  assert.equal(dccResult.normalizedAnalysis.achievements[0].achievementClass, 'Silver');

  const achEntity = dccResult.entityUpserts.find((e) => e.entity_type === 'achievement');
  assert.ok(achEntity);
  assert.equal(achEntity.name, 'War Criminal');
  assert.equal(achEntity.metadata_json.achievementClass, 'Silver');
  assert.equal(achEntity.metadata_json.recipient, 'Carl');

  // Non-DCC book ignores achievements completely
  const nonDccResult = reconcileChapterAnalysis({
    previousRollingState: undefined,
    existingEntities: [],
    rawAnalysis: sampleRawAnalysis,
    chapterNumber: 1,
    chapterTitle: 'Chapter 1',
    bookTitle: 'Jurassic Park',
    author: 'Michael Crichton',
  });

  assert.equal(nonDccResult.normalizedAnalysis.achievements, undefined);
  assert.equal(
    nonDccResult.entityUpserts.some((e) => e.entity_type === 'achievement'),
    false
  );
});

test('reconcileChapterAnalysis tracks traitFirstChapters and traitDetails across chapters', () => {
  const ch1 = reconcileChapterAnalysis({
    previousRollingState: undefined,
    existingEntities: [],
    rawAnalysis: {
      summaryAndSetting: { chapterSummary: 'Ch 1' },
      plotAndConflict: { keyEvents: [], centralConflict: 'Conflict 1' },
      characters: [
        {
          canonicalName: 'Jesse Tuck',
          isNew: true,
          traitsAndCharacteristics: ['Carefree', 'Adventurous'],
          chapterSynopsis: 'Jesse sits beside the spring.',
          visualPrompt: 'Young man in faded suspenders',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
    chapterNumber: 1,
    chapterTitle: 'Chapter 1',
  });

  const ch1CharEnt = ch1.entityUpserts.find((e) => e.entity_type === 'character');
  assert.deepEqual(ch1CharEnt.metadata_json.traitFirstChapters, {
    carefree: 1,
    adventurous: 1,
  });
  assert.deepEqual(ch1.normalizedAnalysis.characters[0].traitDetails, [
    { trait: 'Carefree', firstChapterNumber: 1 },
    { trait: 'Adventurous', firstChapterNumber: 1 },
  ]);

  const ch4 = reconcileChapterAnalysis({
    previousRollingState: ch1.nextRollingState,
    existingEntities: [
      {
        id: 'ent-jesse',
        entity_type: 'character',
        name: 'Jesse Tuck',
        first_chapter_number: 1,
        metadata_json: ch1CharEnt.metadata_json,
      },
    ],
    rawAnalysis: {
      summaryAndSetting: { chapterSummary: 'Ch 4' },
      plotAndConflict: { keyEvents: [], centralConflict: 'Conflict 4' },
      characters: [
        {
          canonicalName: 'Jesse Tuck',
          isNew: false,
          traitsAndCharacteristics: ['Carefree', 'Protective'],
          chapterSynopsis: 'Jesse warns Winnie about the spring.',
          visualPrompt: 'Young man by the spring',
        },
      ],
      importantLocations: [],
      importantItems: [],
      runningThemes: [],
      plotGridUpdates: [],
    },
    chapterNumber: 4,
    chapterTitle: 'Chapter 4',
  });

  const ch4CharEnt = ch4.entityUpserts.find((e) => e.entity_type === 'character');
  assert.deepEqual(ch4CharEnt.metadata_json.traitFirstChapters, {
    carefree: 1,
    adventurous: 1,
    protective: 4,
  });
  assert.deepEqual(ch4.normalizedAnalysis.characters[0].traitDetails, [
    { trait: 'Carefree', firstChapterNumber: 1 },
    { trait: 'Protective', firstChapterNumber: 4 },
  ]);
});




