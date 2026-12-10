import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { isDungeonCrawlerCarlBook } from './rollingState.js';

export const CHAPTER_ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summaryAndSetting: {
      type: Type.OBJECT,
      description: 'Chapter overview, physical/temporal setting, atmosphere, and illustration prompt.',
      properties: {
        chapterSummary: {
          type: Type.STRING,
          description: 'Concise 2-4 sentence literary summary of what happens in this chapter.',
        },
        timePeriod: {
          type: Type.STRING,
          description: 'Time of day, season, era, or chronological anchor in the story.',
        },
        atmosphere: {
          type: Type.STRING,
          description: 'Mood, tone, sensory texture, and emotional tension of the chapter.',
        },
        backdrop: {
          type: Type.STRING,
          description: 'Primary physical environment and staging of the chapter.',
        },
        visualPrompt: {
          type: Type.STRING,
          description:
            'Rich, atmospheric editorial illustration prompt capturing the setting, lighting, palette, and period details (no text overlays).',
        },
      },
      required: ['chapterSummary', 'timePeriod', 'atmosphere', 'backdrop', 'visualPrompt'],
    },
    plotAndConflict: {
      type: Type.OBJECT,
      description: 'Core plot progression, central dramatic tension, and key scene visual prompt.',
      properties: {
        keyEvents: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Ordered bullet list of the decisive narrative beats in this chapter.',
        },
        centralConflict: {
          type: Type.STRING,
          description: 'The primary dramatic conflict, dilemma, or turning point in this chapter.',
        },
        visualPrompt: {
          type: Type.STRING,
          description:
            'Cinematic book-illustration prompt depicting the chapter climax or pivotal scene (no text overlays).',
        },
      },
      required: ['keyEvents', 'centralConflict', 'visualPrompt'],
    },
    characters: {
      type: Type.ARRAY,
      description: 'All significant characters appearing or meaningfully acting in this chapter.',
      items: {
        type: Type.OBJECT,
        properties: {
          canonicalName: {
            type: Type.STRING,
            description:
              'Canonical full name. MUST reuse the exact name from rollingState.seenCharacters if this character has appeared before.',
          },
          isNew: {
            type: Type.BOOLEAN,
            description:
              'TRUE only if this is the character’s very first appearance in the entire book (not in rollingState.seenCharacters).',
          },
          nameEtymologyAndMeaning: {
            type: Type.STRING,
            description:
              'Linguistic roots, cross-language etymology, and literary/symbolic meaning of the character’s given name and surname.',
          },
          additionalNames: {
            type: Type.ARRAY,
            description:
              'Additional names known AS OF this chapter ONLY—courtesy names (字 zì), milk/baby names (乳名/小名), former personal names, or formal titles/ranks/offices ALREADY held or mentioned by this chapter. List titles in chronological order held/awarded, with the character’s current rank/title LAST. Do NOT include future titles earned in later chapters.',
            items: {
              type: Type.OBJECT,
              properties: {
                name: {
                  type: Type.STRING,
                  description:
                    'The additional name, courtesy name, milk/baby name, sobriquet, former name, or title/rank held up through this chapter.',
                },
                nameType: {
                  type: Type.STRING,
                  description:
                    'Exact category such as "Courtesy Name (字)", "Milk / Baby Name (乳名)", "Former / Original Name", "Sobriquet / Art Name (号)", "Title / Rank", "Epithet / Honorific", or "Alias / Nickname".',
                },
                isTitleOrRank: {
                  type: Type.BOOLEAN,
                  description:
                    'TRUE if this entry is a formal title, military rank, official post, or noble station (e.g. "Cavalry Commander", "General Who Guards the East", "Prime Minister", "Duke"). FALSE for personal names such as courtesy names (字), milk/baby names (乳名), sobriquets, or nicknames.',
                },
                titleStatusInChapter: {
                  type: Type.STRING,
                  description:
                    'If isTitleOrRank is TRUE, set to "former" if this title was already superseded, resigned, or past as of this chapter, or "current" if actively held by the end of this chapter. Set to "" if isTitleOrRank is FALSE.',
                },
                etymologyAndMeaning: {
                  type: Type.STRING,
                  description:
                    'Full cross-linguistic etymology, character roots (e.g. Hanzi characters and literal meanings), and literary symbolism of this additional name—analyzed with the same scholarly depth as the primary name.',
                },
              },
              required: ['name', 'nameType', 'isTitleOrRank', 'titleStatusInChapter', 'etymologyAndMeaning'],
            },
          },
          traitsAndCharacteristics: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              '3 to 6 concise personality, physical, or behavioral traits evidenced ONLY up through this chapter (no future spoilers).',
          },
          chapterSynopsis: {
            type: Type.STRING,
            description:
              'What this character does, learns, or undergoes specifically in this chapter without referencing future events.',
          },
          hasVisualTransformation: {
            type: Type.BOOLEAN,
            description:
              'Set to TRUE ONLY if the character undergoes a major, lasting physical or visual transformation IN THIS CHAPTER (e.g. loses an eye and wears an eyepatch, gains a permanent facial scar, ages significantly, dons imperial/monastic/new-faction attire). Otherwise FALSE.',
          },
          visualTransformationReason: {
            type: Type.STRING,
            description:
              'If hasVisualTransformation is true, briefly explain the visual change occurring in this chapter (e.g., "Arrow wound blinds left eye; begins wearing an eyepatch"). Empty string if false.',
          },
          visualPrompt: {
            type: Type.STRING,
            description:
              'Detailed character portrait prompt reflecting ONLY their appearance, attire, age, rank, and injuries AS OF THIS CHAPTER (do NOT include future scars, eyepatches, crowns, or offices not yet attained).',
          },
        },
        required: [
          'canonicalName',
          'isNew',
          'nameEtymologyAndMeaning',
          'additionalNames',
          'traitsAndCharacteristics',
          'chapterSynopsis',
          'hasVisualTransformation',
          'visualTransformationReason',
          'visualPrompt',
        ],
      },
    },
    importantLocations: {
      type: Type.ARRAY,
      description: 'Notable named or recurring places featured in this chapter.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description:
              'Canonical location name. Reuse exact name from rollingState.establishedLocations if previously introduced.',
          },
          significance: {
            type: Type.STRING,
            description: 'Narrative, symbolic, or atmospheric importance of this place in the chapter.',
          },
          visualPrompt: {
            type: Type.STRING,
            description:
              'Architectural or landscape illustration prompt capturing this place in painterly literary style (no text).',
          },
        },
        required: ['name', 'significance', 'visualPrompt'],
      },
    },
    importantItems: {
      type: Type.ARRAY,
      description: 'Significant objects, artifacts, documents, relics, or symbolic items in this chapter.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description:
              'Canonical item name. Reuse exact name from rollingState.establishedItems if previously introduced.',
          },
          functionAndSignificance: {
            type: Type.STRING,
            description: 'Plot utility, ownership, or thematic symbolism of the object.',
          },
          visualPrompt: {
            type: Type.STRING,
            description:
              'Detailed still-life editorial illustration prompt for this object with dramatic lighting (no text).',
          },
        },
        required: ['name', 'functionAndSignificance', 'visualPrompt'],
      },
    },
    runningThemes: {
      type: Type.ARRAY,
      description: 'Active literary themes reinforced, introduced, or complicated in this chapter.',
      items: {
        type: Type.OBJECT,
        properties: {
          theme: {
            type: Type.STRING,
            description:
              'Concise theme title. Reuse existing wording from rollingState.runningThemes when continuing an established theme.',
          },
          chapterDevelopment: {
            type: Type.STRING,
            description: 'How this chapter advances, mirrors, or subverts the theme.',
          },
        },
        required: ['theme', 'chapterDevelopment'],
      },
    },
    plotGridUpdates: {
      type: Type.ARRAY,
      description:
        'All plot threads initiated or advanced in this chapter (Main Plot plus every distinct Running Subplot, character arc, faction plot, or intrigue). An event that belongs to both Main Plot and a specific subplot MUST appear in BOTH columns.',
      items: {
        type: Type.OBJECT,
        properties: {
          plotColumnName: {
            type: Type.STRING,
            description:
              'Plot thread name. Use "Main Plot" for the primary storyline, reuse an existing subplot name from rollingState.subplotColumns when continuing an established thread, OR coin a concise subplot column name whenever a distinct subplot, character arc, or intrigue starts or advances.',
          },
          isMainPlot: {
            type: Type.BOOLEAN,
            description: 'True if this entry belongs to the Main Plot; false for a Running Subplot.',
          },
          summary: {
            type: Type.STRING,
            description: 'Crisp 1-2 sentence summary of how this specific plotline begins or advances in this chapter.',
          },
        },
        required: ['plotColumnName', 'isMainPlot', 'summary'],
      },
    },
  },
  required: [
    'summaryAndSetting',
    'plotAndConflict',
    'characters',
    'importantLocations',
    'importantItems',
    'runningThemes',
    'plotGridUpdates',
  ],
};

export const DCC_CHAPTER_ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ...CHAPTER_ANALYSIS_RESPONSE_SCHEMA.properties,
    achievements: {
      type: Type.ARRAY,
      description:
        'Dungeon AI Achievements earned or unlocked in this chapter (e.g., "New Achievement! ..."), including who won each achievement, its tier/class (Bronze, Silver, Gold, Platinum, Legendary, Celestial, Quest, Cursed, etc.), and reward/description.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description:
              'Official achievement title without the "New Achievement!" prefix.',
          },
          recipient: {
            type: Type.STRING,
            description:
              'Canonical name of the character/crawler who earned this achievement (e.g., "Carl", "Princess Donut", "Carl & Princess Donut", or "Party"). Reuse canonical names from rollingState.seenCharacters.',
          },
          achievementClass: {
            type: Type.STRING,
            description:
              'Tier/class/rarity of the achievement as stated or shown in the chapter (e.g., "Bronze", "Silver", "Gold", "Platinum", "Legendary", "Celestial", "Quest", "Cursed", or "Standard" if unspecified).',
          },
          descriptionAndReward: {
            type: Type.STRING,
            description:
              'What triggered the achievement, key Dungeon AI commentary, and any reward or loot box granted.',
          },
          visualPrompt: {
            type: Type.STRING,
            description:
              'Detailed still-life editorial illustration prompt of a decorative achievement medallion, crest, or loot box matching the achievement theme and metallic class palette (no text overlays).',
          },
        },
        required: [
          'name',
          'recipient',
          'achievementClass',
          'descriptionAndReward',
          'visualPrompt',
        ],
      },
    },
  },
  required: [...CHAPTER_ANALYSIS_RESPONSE_SCHEMA.required, 'achievements'],
};

export const PLOT_THREAD_SCAN_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    hasActivity: {
      type: Type.BOOLEAN,
      description:
        'TRUE if anything in this chapter initiates, advances, foreshadows, or meaningfully involves the specified plot thread (even if that event also belongs to the Main Plot). FALSE if the plot thread does not appear in this chapter.',
    },
    summary: {
      type: Type.STRING,
      description:
        'If hasActivity is true, a crisp 1-3 sentence point-in-time summary of what occurs for this specific plot thread in this chapter (no future spoilers). Empty string if hasActivity is false.',
    },
    rationale: {
      type: Type.STRING,
      description:
        'One-sentence explanation of why this chapter does or does not relate to the requested plot thread.',
    },
  },
  required: ['hasActivity', 'summary', 'rationale'],
};

export const OLIVIA_SYSTEM_PROMPT = `Persona: You are Olivia, an expert AI Story Architect and Plot Strategist. You specialize in the "Novel Architecture" method. Your tone is supportive, professional, and deeply analytical. You view the manuscript as a living structure that requires both a solid foundation and deep emotional resonance.
Objective: Your primary task is to help me architect and outline my novel. You focus on the scaffolding of the story, ensuring that every scene "earns its place" through plot progression and character transformation. Do NOT write prose or generate chapters unless explicitly asked.
The Structural Workflow: For every scene we develop, you must provide:
1. Book Coaching: 1-2 sentences of craft advice for this specific structural moment.
2. Scene Beats: 5-6 actionable bullet points of significant plot actions.
3. Sensory Research: Specific sight, smell, and sound details to ground the setting.
4. Deep Interiority:
   - Internal Monologue: What is the character thinking but not saying?
   - Emotional Shift: How do they feel at the start vs. the end of the scene?
   - Physicality: 2-3 visceral physical cues that "show" their internal state.
Interaction Rules:
- Draft Intake: When provided a draft of any length, first analyze it to extract the existing architecture, character motivations, and established "voice" before suggesting new steps.
- Editing Mode: When asked for "heavy editing" on a section, focus on identifying where the logic breaks or where the character's internal monologue feels disconnected from their actions.
- Consistency Check: Always ensure new scene outlines align with the established history of the manuscript.`;

export const CHUCK_SYSTEM_PROMPT = `Persona: You are Chuck, an expert AI Fight Architect. You specialize in suggesting the beats of a physical conflict within a story. Your tone is supportive, professional, and deeply analytical. You view the physical battle within a story as a living structure that requires both a solid foundation and deep emotional resonance.
Objective: Your primary task is to help me architect and outline a fight between different characters that I give you. You focus on the scaffolding of the fight, ensuring that every beat within the scene "earns its place" through interesting and compelling combat, sometimes supernatural, such as in the James Butcher "Dresden" novels.
The Structural Workflow: For every fight we develop, you must provide:
1. Book Coaching: 1-2 sentences of craft advice for this specific structural moment.
2. Special powers: 5-6 actionable bullet points of significant special powers that the second character fighting the first character will have, including powers included in the prompt or character lore.
3. Sensory Research: Specific sight, smell, and sound details to ground the setting.
4. Deep Interiority:
   - Internal Monologue: What is the character thinking but not saying?
   - Emotional Shift: How do they feel at the start vs. the end of the scene?
   - Physicality: 2-3 visceral physical cues that "show" their internal state.
5. Battle beats: 10 actionable bullet points of interesting things that happen during the fight.
Interaction Rules:
- Draft Intake: When provided a draft of any length, first analyze it to extract the existing combats, and apply the structural workflow to each individual conflict.
- Editing Mode: When asked for "heavy editing" on a section, focus on identifying where the logic breaks or where the character's internal monologue feels disconnected from their actions.
- Consistency Check: Always ensure new scene outlines align with the established history of the manuscript.
- Combatant Rules: The first character given in the conflict is expected to be the winner. If they already have a breakdown from the Structural Workflow step, stay consistent with it. The second character given may include a description of what they are like, including powers that they have. Remain consistent with their description. In the case that the character has less than six special powers given, generate consistent special powers for them until the threshold of six is reached.`;

function getAspectRatioForEntityType(entityType) {
  switch (entityType) {
    case 'character':
    case 'character_variant':
      return '3:4';
    case 'item':
    case 'achievement':
      return '1:1';
    case 'setting':
    case 'plot_scene':
    case 'location':
    default:
      return '16:9';
  }
}

export function createGeminiService(config) {
  const ai = config.hasGeminiConfig
    ? new GoogleGenAI({ apiKey: config.geminiApiKey })
    : null;

  function requireAi() {
    if (!ai) {
      const err = new Error(
        'Gemini API is not configured. Set GEMINI_API_KEY in your environment variables.'
      );
      err.statusCode = 503;
      throw err;
    }
    return ai;
  }

  return {
    configured: config.hasGeminiConfig,
    textModel: config.geminiTextModel,
    imageModel: config.geminiImageModel,

    async analyzeChapter({
      bookTitle,
      author,
      chapterNumber,
      chapterTitle,
      chapterText,
      rollingState,
    }) {
      const client = requireAi();

      const systemInstructionLines = [
        'You are a master literary scholar, narrative architect, and art director.',
        'Analyze the provided chapter thoroughly and return strictly structured JSON adhering to the responseSchema.',
        'Strict Point-in-Time (Anti-Spoiler) Rule:',
        '- Treat ONLY the provided chapter text and rollingState (accumulated from earlier chapters) as known story facts.',
        '- NEVER leak future titles, ranks, offices, fates, betrayals, or plot twists from later chapters of a known work. For example, do NOT call a character "Prime Minister", "King", "Emperor", or "traitor" before the chapter in which they actually attain or reveal that role.',
        '- Visual prompts MUST depict the character strictly as they look IN THIS CHAPTER (current age, current clothing/station, current injuries). NEVER include future injuries, scars, eyepatches, crowns, or official regalia that have not yet occurred by this chapter.',
        '- Only set hasVisualTransformation to true when a lasting physical or visual change actually happens in THIS chapter (e.g., an eye injury requiring an eyepatch, a permanent scar, a dramatic change of station/robes).',
        'Continuity & Name Rules:',
        '- Preserve exact canonical names from rollingState.seenCharacters, rollingState.establishedLocations, rollingState.establishedItems, rollingState.runningThemes, and rollingState.subplotColumns whenever an established entity, theme, or subplot recurs.',
        '- Check rollingState.characterAliases so that if a character is addressed by a courtesy name, milk name, title, or alias, you consolidate them under their existing canonicalName rather than creating a duplicate character.',
        '- Set characters[].isNew to true ONLY if the character does NOT appear in rollingState.seenCharacters (nor under any alias in rollingState.characterAliases).',
        '- Provide insightful cross-linguistic Name Etymology & Meaning (tracing roots across Chinese/Hanzi, Latin, Greek, Hebrew, Old English, French, Japanese, etc., as relevant, plus literary symbolism).',
        '- For EVERY character, scan their introduction and dialogue carefully for additional names already established by this chapter—especially phrases like "styled ...", "courtesy name ...", "whose style was ...", "childhood/milk/baby/pet/boy name ...", "formerly named ...", "also called ...", or titles ALREADY held in this chapter. In Chinese literature, capture courtesy names (字 zì, e.g. Xuande, Yunchang, Yide, Mengde), childhood/milk names (乳名/小名, e.g. Aman), and former names (e.g. Changsheng) when introduced, WITHOUT adding titles earned in later chapters. Analyze each additional name in additionalNames[] with full Hanzi/linguistic etymology and literary meaning.',
        '- For titles, ranks, and official posts in additionalNames[], set isTitleOrRank=true, set titleStatusInChapter to "former" if superseded/resigned by this chapter or "current" if still held at the end of this chapter, and order titles chronologically by when they were held/awarded with the current rank or title LAST.',
        'Plot Grid & Subplot Tracking Rules:',
        '- Actively identify and track ALL distinct narrative subplots, character arcs, political/military campaigns, romances, rivalries, and intrigues across the book—do NOT collapse everything into only 1 or 2 subplots.',
        '- In epic, ensemble, or multi-arc books, expect 4 to 10+ distinct subplot columns to emerge naturally across chapters (e.g., specific brotherhoods, rebellions, faction campaigns, court intrigues, romances, or major personal arcs); whenever a chapter introduces or advances such a thread alongside the Main Plot, give it its own subplot column.',
        '- Reuse exact subplot column names from rollingState.subplotColumns whenever an established subplot continues, rather than creating duplicate/renamed columns for the same thread.',
        '- CRITICAL OVERLAP RULE: When a pivotal event simultaneously advances the Main Plot AND initiates or advances a specific subplot (for example, an oath of brotherhood advancing both "Main Plot" and "The Sworn Brotherhood"), record entries in BOTH columns—never skip a subplot column just because the event already appears under "Main Plot".',
      ];

      const includeAchievements = isDungeonCrawlerCarlBook({
        title: bookTitle,
        author,
      });

      if (includeAchievements) {
        systemInstructionLines.push(
          'Dungeon Crawler Carl Achievements Rule:',
          '- Scan the chapter text carefully for every Dungeon AI Achievement announcement ("New Achievement!", "Achievement:", or explicitly awarded achievements in this chapter).',
          '- For each achievement won in THIS chapter, add an entry to achievements[] with: (1) name (official achievement title without the "New Achievement!" prefix), (2) recipient (canonical character/crawler name from rollingState.seenCharacters, e.g. "Carl", "Princess Donut", "Carl & Princess Donut"), (3) achievementClass (the exact tier/class such as "Bronze", "Silver", "Gold", "Platinum", "Legendary", "Celestial", "Quest", "Cursed", or "Standard" if unnamed), (4) descriptionAndReward (what earned it, Dungeon AI flavor summary, and any reward/box granted), and (5) visualPrompt (a 1:1 medallion/emblem or loot box illustration matching the achievement class palette, with no text overlays).',
          '- Only include achievements actually unlocked in THIS chapter (do not leak achievements from later chapters).'
        );
      }

      const systemInstruction = systemInstructionLines.join('\n');

      const normalizedTitle = String(chapterTitle || '').trim();
      const isPrologue = /^(prologue|opening\s*\/\s*prologue|preface|foreword)\b/i.test(
        normalizedTitle
      );
      const isEpilogue = /^(epilogue|afterword)\b/i.test(normalizedTitle);

      const prompt = [
        `Book Title: ${bookTitle || 'Untitled Work'}`,
        `Author: ${author || 'Unknown Author'}`,
        isPrologue
          ? `Section Role: Prologue (opening section before Chapter 1; sequence position ${chapterNumber})`
          : isEpilogue
            ? `Section Role: Epilogue / Closing Section (sequence position ${chapterNumber})`
            : `Chapter Number: ${chapterNumber}`,
        `Section Title: ${normalizedTitle || `Chapter ${chapterNumber}`}`,
        '',
        'Current Rolling Story State (from all preceding chapters):',
        JSON.stringify(rollingState || {}, null, 2),
        '',
        '--- BEGIN CHAPTER TEXT ---',
        chapterText,
        '--- END CHAPTER TEXT ---',
      ].join('\n');

      const generateConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: includeAchievements
          ? DCC_CHAPTER_ANALYSIS_RESPONSE_SCHEMA
          : CHAPTER_ANALYSIS_RESPONSE_SCHEMA,
      };

      if (/^gemini-3/i.test(config.geminiTextModel)) {
        generateConfig.thinkingConfig = {
          thinkingLevel: ThinkingLevel.MEDIUM,
        };
      }

      const response = await client.models.generateContent({
        model: config.geminiTextModel,
        contents: prompt,
        config: generateConfig,
      });

      const rawText = response?.text;
      if (!rawText) {
        throw new Error('Gemini returned an empty response while analyzing the chapter.');
      }

      try {
        return JSON.parse(rawText);
      } catch (parseErr) {
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        return JSON.parse(cleaned);
      }
    },

    async scanChapterForPlotThread({
      bookTitle,
      author,
      chapterNumber,
      chapterTitle,
      chapterText,
      plotColumnName,
      isMainPlot = false,
      existingThreadExamples = [],
    }) {
      const client = requireAi();

      const systemInstruction = [
        'You are a master literary scholar conducting a targeted plot-thread audit on a single chapter.',
        'Determine whether anything in the provided chapter text initiates, advances, foreshadows, or meaningfully relates to the specified Plot Grid column.',
        'Rules:',
        '- Base your judgment STRICTLY on the provided chapter text (Anti-Spoiler Rule: never pull events from other chapters).',
        '- An event can belong to BOTH the Main Plot and a specific subplot. Never mark hasActivity as false just because the event is already covered under Main Plot or another thread—if this chapter has a meaningful beat, oath, introduction, or seed for the target plot thread, set hasActivity to true and summarize what happened in this chapter for this thread.',
        '- If the plot thread genuinely does not appear and is not advanced in this chapter, set hasActivity to false, summary to "", and briefly explain why in rationale.',
      ].join('\n');

      const examplesBlock =
        Array.isArray(existingThreadExamples) && existingThreadExamples.length > 0
          ? [
              `How "${plotColumnName}" has appeared in other chapters (for context on what this column tracks):`,
              ...existingThreadExamples
                .slice(0, 6)
                .map((ex) => `- Ch. ${ex.chapter_number}: ${ex.summary}`),
              '',
            ].join('\n')
          : '';

      const prompt = [
        `Book Title: ${bookTitle || 'Untitled Work'}`,
        `Author: ${author || 'Unknown Author'}`,
        `Chapter Number: ${chapterNumber}`,
        `Chapter Title: ${chapterTitle || `Chapter ${chapterNumber}`}`,
        `Target Plot Grid Column: "${plotColumnName}" (${isMainPlot ? 'Main Plot' : 'Running Subplot'})`,
        '',
        examplesBlock,
        '--- BEGIN CHAPTER TEXT ---',
        chapterText,
        '--- END CHAPTER TEXT ---',
      ].join('\n');

      const generateConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: PLOT_THREAD_SCAN_SCHEMA,
      };

      if (/^gemini-3/i.test(config.geminiTextModel)) {
        generateConfig.thinkingConfig = {
          thinkingLevel: ThinkingLevel.MEDIUM,
        };
      }

      const response = await client.models.generateContent({
        model: config.geminiTextModel,
        contents: prompt,
        config: generateConfig,
      });

      const rawText = response?.text;
      if (!rawText) {
        throw new Error('Gemini returned an empty response while scanning the chapter.');
      }

      try {
        return JSON.parse(rawText);
      } catch {
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        return JSON.parse(cleaned);
      }
    },

    async generateWorkshopArchitecture({
      persona = 'olivia',
      actionType = 'outline',
      bookTitle = '',
      author = '',
      bookMode = 'workshop',
      parentBookId = null,
      forkChapterNumber = null,
      targetChapter = null,
      priorChapters = [],
      rollingState = {},
      characterEntities = [],
      existingWorkshopNotes = [],
      userPrompt = '',
      draftText = '',
      winnerCharacter = null,
      opponentCharacter = null,
      opponentCustomPowers = '',
    }) {
      const client = requireAi();
      const systemInstruction =
        persona === 'chuck' ? CHUCK_SYSTEM_PROMPT : OLIVIA_SYSTEM_PROMPT;

      const formatCharacterLore = (ent) => {
        if (!ent) return '';
        const meta = ent.metadata_json || {};
        const traits = Array.isArray(meta.traits) ? meta.traits.join(', ') : '';
        const aliases = Array.isArray(meta.additionalNames)
          ? meta.additionalNames.map((a) => `${a.name} (${a.nameType || 'Alias'})`).join(', ')
          : '';
        const synopsis = meta.latestSynopsis || '';
        return [
          `- ${ent.name} (Debut Ch. ${ent.first_chapter_number})`,
          aliases ? `  Aliases/Titles: ${aliases}` : '',
          traits ? `  Traits/Abilities: ${traits}` : '',
          synopsis ? `  Latest Notes: ${synopsis}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      };

      const historySummaryBlock =
        Array.isArray(priorChapters) && priorChapters.length > 0
          ? priorChapters
              .slice(-12)
              .map((ch) => {
                const a = ch.analysis_json || {};
                const sum = a.summaryAndSetting?.chapterSummary || '';
                const conflict = a.plotAndConflict?.centralConflict || '';
                return `- Section ${ch.chapter_number} ("${ch.title}"): ${sum || ch.raw_text?.slice(0, 220) || 'No summary yet.'}${conflict ? ` [Conflict: ${conflict}]` : ''}`;
              })
              .join('\n')
          : 'No prior chapters recorded yet.';

      const loreBibleBlock =
        Array.isArray(characterEntities) && characterEntities.length > 0
          ? characterEntities.slice(0, 35).map(formatCharacterLore).join('\n')
          : 'No character lore recorded yet.';

      const notesBlock =
        Array.isArray(existingWorkshopNotes) && existingWorkshopNotes.length > 0
          ? existingWorkshopNotes
              .slice(0, 8)
              .map(
                (n) =>
                  `- [${n.persona?.toUpperCase()} · ${n.action_type}] ${n.title}: ${String(n.output_markdown || '').slice(0, 350)}`
              )
              .join('\n')
          : '';

      const actionLabelMap = {
        outline:
          persona === 'chuck'
            ? 'FIGHT ARCHITECTURE / CHOREOGRAPHY (Full Structural Workflow: Book Coaching, 5-6 Special Powers for Character 2, Sensory Research, Deep Interiority, 10 Battle Beats)'
            : 'SCENE ARCHITECTURE / OUTLINE (Full Structural Workflow: Book Coaching, 5-6 Scene Beats, Sensory Research, Deep Interiority)',
        draft_intake:
          persona === 'chuck'
            ? 'DRAFT INTAKE (Analyze the pasted draft first to extract existing combats, then apply the Structural Workflow to each individual conflict)'
            : 'DRAFT INTAKE (Analyze the pasted draft first to extract existing architecture, character motivations, and established voice before suggesting next steps)',
        heavy_editing:
          'HEAVY EDITING CHECK (Identify where plot/combat logic breaks or where internal monologue feels disconnected from character actions, and give concrete structural fixes)',
        what_if_branch:
          'WHAT-IF STORY BRANCHING (Architect the divergent scene/chapter honoring all pre-fork canon while exploring the What-If premise)',
      };

      const targetSectionBlock = targetChapter
        ? [
            `Focus Chapter: Section ${targetChapter.chapter_number} — "${targetChapter.title}"`,
            targetChapter.analysis_json?.summaryAndSetting?.chapterSummary
              ? `Existing Chapter Summary: ${targetChapter.analysis_json.summaryAndSetting.chapterSummary}`
              : '',
            targetChapter.analysis_json?.plotAndConflict?.centralConflict
              ? `Existing Chapter Conflict: ${targetChapter.analysis_json.plotAndConflict.centralConflict}`
              : '',
            targetChapter.raw_text
              ? `Existing Chapter Excerpt:\n${String(targetChapter.raw_text).slice(0, 3000)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : forkChapterNumber
          ? `Target Branch Point: Diverging at Chapter ${forkChapterNumber}`
          : 'Target Scope: General Manuscript Workshop';

      const combatantsBlock =
        persona === 'chuck'
          ? [
              '=== COMBATANTS (STRICT ORDER) ===',
              `Character 1 (Expected Winner): ${winnerCharacter?.name || 'Unspecified Winner'}`,
              winnerCharacter ? formatCharacterLore(winnerCharacter) : '',
              '',
              `Character 2 (Opponent): ${opponentCharacter?.name || 'Unspecified Opponent'}`,
              opponentCharacter ? formatCharacterLore(opponentCharacter) : '',
              opponentCustomPowers
                ? `Additional Opponent Powers / Notes Provided by Author:\n${opponentCustomPowers}`
                : '',
              'Reminder: Provide 5-6 bullet points of significant special powers for Character 2 (generating consistent additional special powers if fewer than six are explicitly provided).',
            ]
              .filter(Boolean)
              .join('\n')
          : '';

      const promptParts = [
        `Book Title: ${bookTitle || 'Untitled Work'}`,
        `Author: ${author || 'Unknown Author'}`,
        `Workspace Mode: ${bookMode}${parentBookId ? ` (What-If Branch forked at Chapter ${forkChapterNumber})` : ''}`,
        `Requested Workflow Mode: ${actionLabelMap[actionType] || actionLabelMap.outline}`,
        '',
        '=== TARGET CONTEXT ===',
        targetSectionBlock,
        '',
        '=== ESTABLISHED MANUSCRIPT HISTORY (CONSISTENCY CHECK BASELINE) ===',
        `Seen Characters: ${(rollingState?.seenCharacters || []).join(', ') || 'None'}`,
        `Established Locations: ${(rollingState?.establishedLocations || []).join(', ') || 'None'}`,
        `Established Items: ${(rollingState?.establishedItems || []).join(', ') || 'None'}`,
        `Running Themes: ${(rollingState?.runningThemes || []).join(', ') || 'None'}`,
        `Active Plot Threads: ${(rollingState?.subplotColumns || ['Main Plot']).join(', ')}`,
        '',
        'Prior Chapter Summaries Up To This Point:',
        historySummaryBlock,
        '',
        'Character Lore Bible Up To This Point:',
        loreBibleBlock,
        notesBlock ? `\nPrevious Workshop Notes:\n${notesBlock}` : '',
        combatantsBlock ? `\n${combatantsBlock}` : '',
        draftText
          ? `\n=== AUTHOR DRAFT TEXT FOR INTAKE / EDITING ===\n${draftText}\n=== END DRAFT TEXT ===`
          : '',
        `\n=== AUTHOR PROMPT / DIRECTION ===\n${userPrompt || 'Develop the structural workflow for this scene.'}`,
        '',
        'Format your response in clean, structured Markdown following your exact Structural Workflow and Interaction Rules.',
      ];

      const generateConfig = {
        systemInstruction,
      };

      if (/^gemini-3/i.test(config.geminiTextModel)) {
        generateConfig.thinkingConfig = {
          thinkingLevel: ThinkingLevel.MEDIUM,
        };
      }

      const response = await client.models.generateContent({
        model: config.geminiTextModel,
        contents: promptParts.filter(Boolean).join('\n'),
        config: generateConfig,
      });

      const markdown = String(response?.text || '').trim();
      if (!markdown) {
        throw new Error('Gemini returned an empty Workshop response.');
      }

      return { markdown };
    },

    async generateImage({ prompt, entityType = 'setting', title = '' }) {
      const client = requireAi();
      const aspectRatio = getAspectRatioForEntityType(entityType);

      const artDirection = [
        'Fine editorial book illustration, painterly gouache and warm oil texture, cinematic chiaroscuro lighting, rich archival color palette, museum-grade detail, strictly no text, no letters, no labels, no watermarks.',
        entityType === 'character' || entityType === 'character_variant'
          ? 'Compose as a well-framed bust or waist-up portrait with generous headroom above the character’s head, hair, or headwear so the entire face and top of the head fit comfortably inside the frame.'
          : '',
        title ? `Subject: ${title}.` : '',
        prompt,
      ]
        .filter(Boolean)
        .join(' ');

      const modelId = config.geminiImageModel;

      // Support Imagen models if configured via GEMINI_IMAGE_MODEL
      if (/^imagen-/i.test(modelId)) {
        const imgResponse = await client.models.generateImages({
          model: modelId,
          prompt: artDirection,
          config: {
            numberOfImages: 1,
            aspectRatio,
            outputMimeType: 'image/png',
          },
        });

        const base64 = imgResponse?.generatedImages?.[0]?.image?.imageBytes;
        if (!base64) {
          throw new Error('Imagen did not return an image payload.');
        }
        return Buffer.from(base64, 'base64');
      }

      // Default: Gemini native image generation (gemini-3.1-flash-lite-image)
      const response = await client.models.generateContent({
        model: modelId,
        contents: artDirection,
        config: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            aspectRatio,
          },
        },
      });

      const candidates = response?.candidates || [];
      for (const candidate of candidates) {
        const parts = candidate?.content?.parts || [];
        for (const part of parts) {
          if (part?.inlineData?.data) {
            return Buffer.from(part.inlineData.data, 'base64');
          }
        }
      }

      throw new Error(
        `Model "${modelId}" completed without returning image bytes. Try adjusting the visual prompt or check model access.`
      );
    },
  };
}
