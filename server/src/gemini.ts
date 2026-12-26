import { GoogleGenAI } from '@google/genai';
import {
  isStandalonePunctuation,
  isWordFree,
  splitSingleEntryTokens,
} from '../../shared/freeWords.js';
import type { Genre } from '../../shared/genres.js';

export interface StreamCallbacks {
  onReset: () => void;
  onTitle: (title: string) => void;
  onChunk: (chunk: string) => void;
}

export interface StreamResult {
  title: string;
  body: string;
  isDemoMode: boolean;
  error?: string;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getModelName(): string {
  return process.env.GEMINI_MODEL?.trim() || 'models/gemini-3.5-flash-lite';
}

function isJsonError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /json|unexpected end|unexpected token|incomplete json/i.test(msg);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizePromptSentence(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'A mysterious bucket of popcorn burst to life at midnight.';
  return /[.!?]["'”’)\]]*$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

function pickSubjectWord(cleaned: string): string {
  const words = cleaned.split(/\s+/).filter(Boolean);
  const stopWords = new Set([
    'about',
    'after',
    'again',
    'always',
    'around',
    'because',
    'before',
    'behind',
    'between',
    'could',
    'during',
    'every',
    'everybody',
    'everyone',
    'inside',
    'never',
    'outside',
    'really',
    'should',
    'somebody',
    'someone',
    'suddenly',
    'their',
    'there',
    'these',
    'thing',
    'things',
    'those',
    'through',
    'under',
    'where',
    'which',
    'while',
    'without',
    'would',
  ]);
  const cleanedWords = words
    .map((w) => w.replace(/[^a-zA-Z'-]/g, ''))
    .filter((w) => w.length >= 4);
  const picked =
    cleanedWords.find((w) => !stopWords.has(w.toLowerCase()) && !w.toLowerCase().endsWith('ly')) ||
    cleanedWords[cleanedWords.length - 1] ||
    words[0]?.replace(/[^a-zA-Z'-]/g, '') ||
    'Popcorn';
  return picked[0].toUpperCase() + picked.slice(1).toLowerCase();
}

function buildDemoStory(promptText: string, genre: Genre): { title: string; body: string } {
  const storyCore = normalizePromptSentence(promptText);
  const focalWord = pickSubjectWord(storyCore);
  const lowerCore = storyCore.charAt(0).toLowerCase() + storyCore.slice(1);

  const templates: Record<string, { title: string; paragraphs: string[] }> = {
    noir: {
      title: `Shadows Over the ${focalWord}`,
      paragraphs: [
        `The streetlamps bled amber across the wet asphalt as it happened: ${storyCore} Not a soul on Fifth Street blinked—around here, trouble always showed up uninvited and left its footprints in the rain.`,
        `Every second stretched like cheap cigar smoke while the chaos around the ${focalWord.toLowerCase()} spiraled out of control. Shadows lengthened against the brick walls, a saxophone wailed from a basement joint down the block, and nobody was walking away with clean hands tonight.`,
        `By the time the fog rolled off the harbor, the whole affair had left its mark on the city's cold concrete. One glance back at the scene told the whole truth—some nights just refuse to stay quiet.`,
      ],
    },
    'space-opera': {
      title: `Starfall of the ${focalWord}`,
      paragraphs: [
        `Across the starlit expanse of the outer sector, alarms flashed violet as events erupted without warning: ${storyCore} The shockwave rattled every bulkhead in orbit, turning a routine voyage into an interstellar spectacle.`,
        `Thrusters roared at full burn as the commotion surrounding the ${focalWord.toLowerCase()} tore straight across the nebula's shimmering dust lanes. Shield generators hummed, starlight bent around the hull, and the fate of the entire quadrant hung on the very next move.`,
        `When the hyperdrive wake finally cleared, twin moons shone down on the aftermath—a moment so audacious it would be etched into the star-charts for centuries to come.`,
      ],
    },
    'gothic-horror': {
      title: `Beneath the ${focalWord}`,
      paragraphs: [
        `Thunder cracked above the ivy-choked gables at the exact instant it began: ${storyCore} Candles guttered along the stone corridor, casting tall, trembling silhouettes that seemed to lean closer with every heartbeat.`,
        `A chill wind crept beneath the floorboards as the uncanny spectacle of the ${focalWord.toLowerCase()} deepened. Floorboards groaned, ancient portraits seemed to narrow their painted eyes, and the night air tasted faintly of storm-clouds and old secrets.`,
        `As the distant bell tower tolled midnight, an eerie hush fell over the scene—leaving behind only the faintest shiver and a memory that refused to fade with the dawn.`,
      ],
    },
    'rom-com': {
      title: `Crazy Little Thing Called ${focalWord}`,
      paragraphs: [
        `Of all the wildly improbable Tuesdays to forget an umbrella, this one took the crown: ${storyCore} Half the sidewalk froze mid-latte, witnessing the kind of chaotic magic that only happens when nobody has a backup plan.`,
        `Naturally, one thing snowballed straight into another around the ${focalWord.toLowerCase()}—witty banter flying faster than taxi cabs, timing so catastrophically bad it looped right back around to charming, and a crowd of strangers quietly rooting for a happy ending.`,
        `By sunset, laughter had completely hijacked the whole disaster, proving that sometimes the messiest plot twists turn out to be the ones worth keeping.`,
      ],
    },
    'high-fantasy': {
      title: `Chronicle of the ${focalWord}`,
      paragraphs: [
        `Beneath a sky streaked with gold and thunder, the fateful moment unfolded before every witness in the realm: ${storyCore} Sparks of wild magic rippled through the cobblestones, startling ravens from the high towers.`,
        `What began with the ${focalWord.toLowerCase()} swiftly swelled into a deed worthy of ancient song—cloaks snapping in the gale, steel ringing against stone, and improbable courage turning sheer absurdity into legend.`,
        `When calm returned to the valley, the bards were already tuning their lutes, eager to carry every astonishing detail across the seven kingdoms.`,
      ],
    },
    'wild-west': {
      title: `High Noon for the ${focalWord}`,
      paragraphs: [
        `Heat shimmered off the red canyon dust when everything broke loose in the middle of Main Street: ${storyCore} Boots stopped mid-stride on the wooden boardwalk, and even the desert wind held its breath.`,
        `Dust devils swirled around the ${focalWord.toLowerCase()} as the standoff escalated with split-second grit and dry frontier nerve. Hat brims tilted low against the blazing sun, waiting to see who would blink first.`,
        `By the time the canyon shadows stretched long across the trail, folks up and down the territory knew they had just witnessed the wildest afternoon since the railroad came through.`,
      ],
    },
    'nature-doc': {
      title: `Untamed: The ${focalWord}`,
      paragraphs: [
        `In the quiet hush of the late afternoon, a truly astonishing behavioral sequence begins: ${storyCore} Rarely have observers witnessed such bold, unscripted spectacle unfold right out in the open.`,
        `Watch closely as every movement revolves around the ${focalWord.toLowerCase()}—a masterclass in improvisation, driven by sheer instinct and an utter disregard for conventional biology.`,
        `As golden light softens across the horizon, equilibrium gradually returns, leaving the ecosystem forever changed by one unforgettable afternoon.`,
      ],
    },
    cyberpunk: {
      title: `Overclock: ${focalWord}`,
      paragraphs: [
        `Neon rain sizzled against chrome rooftops the split-second everything went sideways: ${storyCore} Holographic billboards flickered in sympathy, bathing the slick overpass in electric cyan and magenta.`,
        `Adrenaline spiked as the commotion around the ${focalWord.toLowerCase()} tripped half the grid's sensors, forcing split-second pivots through crowded night-markets and humming drone lanes.`,
        `By the time the skyline settled back into its synth-hum rhythm, the entire megacity had a brand-new urban myth pulsing through its wires.`,
      ],
    },
    pirate: {
      title: `Tempest of the ${focalWord}`,
      paragraphs: [
        `Salt spray crashed over the weathered oak deck just as the madness erupted under a blazing tropical sky: ${storyCore} Sails snapped taut in the trade wind while gulls wheeled wildly overhead.`,
        `Every boot scrambled across the pitching planks as the uproar over the ${focalWord.toLowerCase()} shook the whole vessel from bowsprit to stern—ropes whipping, compass needles spinning, and daring improvised schemes flying faster than cannon smoke.`,
        `When the squall finally blew past the horizon, the sea calmed to emerald glass, carrying onward the most outrageous tale ever sworn over a mug of ginger brew.`,
      ],
    },
    'soap-opera': {
      title: `Passion of the ${focalWord}`,
      paragraphs: [
        `Beneath the glittering chandelier, a collective gasp echoed across the grand foyer as the unthinkable happened right before everyone's eyes: ${storyCore} Not a single crystal glass survived the sheer emotional whiplash.`,
        `Eyes widened in dramatic close-up as the fallout over the ${focalWord.toLowerCase()} tore open old rivalries, whispered betrayals, and at least two suspiciously timed entrances from the veranda.`,
        `And just when everyone thought the drama had peaked, a heavy velvet curtain rustled in the doorway—setting the stage for an even more outrageous tomorrow.`,
      ],
    },
    'true-crime': {
      title: `The ${focalWord} Incident`,
      paragraphs: [
        `On paper, it looked like an ordinary afternoon—until the exact sequence of events began that nobody has been able to stop talking about since: ${storyCore} Three separate bystanders checked their watches, realizing immediately that nothing about this was accidental.`,
        `Step by step, every clue led straight back to the ${focalWord.toLowerCase()}, raising more questions than answers as timelines overlapped and small details took on sudden, unmistakable weight.`,
        `Even now, when locals walk past the exact spot where ${lowerCore.replace(/[.!?]+$/, '')}, they still pause and shake their heads at how swiftly it all unfolded.`,
      ],
    },
    'fairy-tale': {
      title: `Once Upon a ${focalWord}`,
      paragraphs: [
        `Once upon a time, in a lively corner of the world where strange wonders were never far away, ${lowerCore} The clouds themselves seemed to pause overhead, delighted by the sudden turn of events.`,
        `Before a single hour had passed, the magic swirling around the ${focalWord.toLowerCase()} grew grander and sillier with every beat, drawing curious creatures and unexpected allies into the heart of the adventure.`,
        `When the stars finally twinkled awake, every twist had settled into a joyful ending—and everyone agreed no storybook had ever begun quite so wonderfully.`,
      ],
    },
  };

  const chosen = templates[genre.id] ?? {
    title: `The ${focalWord} ${genre.name}`,
    paragraphs: [
      `${storyCore} From that very first instant, the scene surged straight into full ${genre.name.toLowerCase()} energy.`,
      `Moment by moment, the events around the ${focalWord.toLowerCase()} escalated with vivid details, sharp twists, and unforgettable character reactions.`,
      `By the final beat, what began as a handful of spontaneous words had blossomed into a complete tale with a punchy finish.`,
    ],
  };

  return {
    title: chosen.title,
    body: chosen.paragraphs.join('\n\n'),
  };
}

async function streamDemoStory(
  promptText: string,
  genre: Genre,
  callbacks: StreamCallbacks,
  shouldAbort: () => boolean,
): Promise<StreamResult> {
  const { title, body } = buildDemoStory(promptText, genre);
  callbacks.onTitle(title);

  const tokens = body.split(/(\s+)/);
  let assembled = '';
  let buffer = '';

  for (let i = 0; i < tokens.length; i++) {
    if (shouldAbort()) {
      return { title, body: assembled, isDemoMode: true };
    }
    buffer += tokens[i];
    if (buffer.length >= 14 || tokens[i].includes('\n') || i === tokens.length - 1) {
      assembled += buffer;
      callbacks.onChunk(buffer);
      buffer = '';
      await delay(32);
    }
  }

  return { title, body: assembled, isDemoMode: true };
}

function parseFullStoryResponse(rawText: string, fallbackTitle: string): { title: string; body: string } {
  const trimmed = rawText.trim();
  const newlineIdx = trimmed.indexOf('\n');
  if (newlineIdx === -1) {
    return { title: fallbackTitle, body: trimmed };
  }
  const firstLine = trimmed.slice(0, newlineIdx).trim();
  const remainder = trimmed.slice(newlineIdx + 1).replace(/^\n+/, '').trim();
  if (/^TITLE\s*:/i.test(firstLine)) {
    const extracted = firstLine.replace(/^TITLE\s*:/i, '').trim().replace(/^["']|["']$/g, '');
    return {
      title: extracted.length > 0 ? extracted : fallbackTitle,
      body: remainder,
    };
  }
  return { title: fallbackTitle, body: trimmed };
}

async function dripStreamStory(
  title: string,
  body: string,
  callbacks: StreamCallbacks,
  shouldAbort: () => boolean,
): Promise<string> {
  callbacks.onTitle(title);
  const tokens = body.split(/(\s+)/);
  let assembled = '';
  let buffer = '';

  for (let i = 0; i < tokens.length; i++) {
    if (shouldAbort()) {
      return assembled;
    }
    buffer += tokens[i];
    if (buffer.length >= 16 || tokens[i].includes('\n') || i === tokens.length - 1) {
      assembled += buffer;
      callbacks.onChunk(buffer);
      buffer = '';
      await delay(28);
    }
  }
  return assembled;
}

export async function streamRemixStory(
  promptText: string,
  genre: Genre,
  callbacks: StreamCallbacks,
  shouldAbort: () => boolean,
): Promise<StreamResult> {
  if (!isGeminiConfigured()) {
    return streamDemoStory(promptText, genre, callbacks, shouldAbort);
  }

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getModelName();
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    `You are the master storyteller for a lively party game called "Popcorn Remix".`,
    `A group of friends built this short popcorn story together one word at a time:`,
    `"""`,
    promptText,
    `"""`,
    ``,
    `Your job: DIRECTLY EXPAND their exact story into a vivid, entertaining short story written in the genre: **${genre.name}** (${genre.tagline}).`,
    `Style direction: ${genre.stylePrompt}`,
    ``,
    `CRITICAL STORYTELLING RULES:`,
    `1. First line MUST be exactly: TITLE: <a clever, punchy title grounded in the players' story and this genre>`,
    `2. Follow with a blank line, then write 2 to 4 vivid paragraphs (~200 to 320 words total).`,
    `3. EXPAND THE PLAYERS' ACTUAL STORY DIRECTLY: Keep the players' exact characters, objects, actions, and plot events as the real, literal center of the story. Flesh out the setting, sensory details, character motivations, dialogue, comedic or dramatic escalation, and a satisfying climax and ending that naturally grows out of what they wrote.`,
    `4. DO NOT use a framing story or meta-device! NEVER say "someone heard a rumor that...", "a detective read a journal entry...", "a signal was intercepted...", "word spread through town...", or put the players' prompt inside quotation marks as a story-within-a-story. Jump straight into narrating THEIR events as actually happening.`,
    `5. Embrace every goofy, surreal, or chaotic word the players added—commit to their exact plot wholeheartedly in the voice of ${genre.name}.`,
    `6. Keep the tone fun, lively, and party-friendly (PG-13), with a memorable final line.`,
    `7. Do not include markdown headings, bullet lists, or commentary outside the TITLE line and story paragraphs.`,
  ].join('\n');

  const maxAttempts = 3;
  let lastErrorMessage = 'Gemini request failed';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (shouldAbort()) {
      return { title: `A ${genre.name} Remix`, body: '', isDemoMode: false };
    }

    if (attempt > 1) {
      callbacks.onReset();
      await delay(350 * (attempt - 1));
      if (shouldAbort()) {
        return { title: `A ${genre.name} Remix`, body: '', isDemoMode: false };
      }
    }

    try {
      if (attempt < maxAttempts) {
        const responseStream = await ai.models.generateContentStream({
          model,
          contents: prompt,
          config: {
            temperature: 1.0,
            maxOutputTokens: 800,
          },
        });

        let rawBuffer = '';
        let titleParsed = false;
        let title = `A ${genre.name} Remix`;
        let body = '';

        for await (const chunk of responseStream) {
          if (shouldAbort()) {
            return { title, body, isDemoMode: false };
          }

          const text = chunk.text ?? '';
          if (!text) continue;

          if (!titleParsed) {
            rawBuffer += text;
            const newlineIdx = rawBuffer.indexOf('\n');
            if (newlineIdx !== -1) {
              const firstLine = rawBuffer.slice(0, newlineIdx).trim();
              const remainder = rawBuffer.slice(newlineIdx + 1).replace(/^\n+/, '');

              if (/^TITLE\s*:/i.test(firstLine)) {
                const extracted = firstLine
                  .replace(/^TITLE\s*:/i, '')
                  .trim()
                  .replace(/^["']|["']$/g, '');
                if (extracted.length > 0) {
                  title = extracted;
                }
                callbacks.onTitle(title);
                titleParsed = true;
                if (remainder.length > 0) {
                  body += remainder;
                  callbacks.onChunk(remainder);
                }
              } else {
                callbacks.onTitle(title);
                titleParsed = true;
                const fullStart = `${firstLine}\n${remainder}`;
                body += fullStart;
                callbacks.onChunk(fullStart);
              }
              rawBuffer = '';
            }
          } else {
            body += text;
            callbacks.onChunk(text);
          }
        }

        if (!titleParsed && rawBuffer.trim().length > 0) {
          callbacks.onTitle(title);
          body = rawBuffer.trim();
          callbacks.onChunk(body);
        }

        return { title, body: body.trim(), isDemoMode: false };
      } else {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 1.0,
            maxOutputTokens: 800,
          },
        });

        const fullText = response.text ?? '';
        if (!fullText.trim()) {
          throw new Error('Empty response from Gemini');
        }
        const parsed = parseFullStoryResponse(fullText, `A ${genre.name} Remix`);
        const streamedBody = await dripStreamStory(parsed.title, parsed.body, callbacks, shouldAbort);
        return { title: parsed.title, body: streamedBody.trim(), isDemoMode: false };
      }
    } catch (err) {
      lastErrorMessage = err instanceof Error ? err.message : 'Gemini request failed';
      const jsonErr = isJsonError(err);
      if (jsonErr && attempt < maxAttempts) {
        console.warn(
          `[gemini] Attempt ${attempt}/${maxAttempts} hit JSON error (${lastErrorMessage}); retrying...`,
        );
        continue;
      }
      console.error(
        `[gemini] Attempt ${attempt}/${maxAttempts} failed (${lastErrorMessage}); falling back to demo storyteller.`,
      );
      break;
    }
  }

  callbacks.onReset();
  const fallback = await streamDemoStory(promptText, genre, callbacks, shouldAbort);
  return {
    ...fallback,
    error: `Live Gemini call failed (${lastErrorMessage}); showed built-in Demo Storyteller instead.`,
  };
}

function buildFallbackLuckyTokens(
  storySoFar: string,
  remainingMain: number,
  remainingFree: number,
): string[] {
  const trimmed = storySoFar.trim();
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

  if (remainingMain <= 0) {
    if (remainingFree <= 0) return [];
    return [pick(['and', 'in', 'with', 'then', '.', '!']).replace('then', 'while')];
  }

  if (!trimmed) {
    const openers: string[][] = [
      ['Suddenly', 'a'],
      ['Yesterday', 'the'],
      ['Captain', 'was'],
      ['The', 'raccoon'],
      ['A', 'sparkling'],
      ['Midnight', 'arrived'],
    ];
    const chosen = pick(openers);
    return filterTokensToBudget(chosen, remainingMain, remainingFree);
  }

  const continuations: string[][] = [
    ['the', 'flamingo'],
    ['juggled', 'a'],
    ['exploded', '!'],
    ['whispered', 'to'],
    ['in', 'pancakes'],
    ['sprinted', 'over'],
    ['a', 'accordion'],
    ['discovered', 'the'],
    ['.', 'Suddenly'],
    ['wobbled', 'into'],
    ['tacos', '!'],
    ['vanished', 'with'],
  ];

  const chosen = pick(continuations);
  return filterTokensToBudget(chosen, remainingMain, remainingFree);
}

function filterTokensToBudget(
  rawTokens: string[],
  remainingMain: number,
  remainingFree: number,
): string[] {
  const accepted: string[] = [];
  let mainLeft = remainingMain;
  let freeLeft = remainingFree;

  for (const raw of rawTokens) {
    const piece = raw.trim();
    if (!piece || /\s/.test(piece)) continue;
    const split = splitSingleEntryTokens(piece, true, false);
    if (!split) continue;
    for (const tok of split) {
      if (tok.kind === 'main') {
        if (mainLeft > 0) {
          accepted.push(tok.text);
          mainLeft -= 1;
        }
      } else if (freeLeft > 0) {
        accepted.push(tok.text);
        freeLeft -= 1;
      }
    }
  }
  return accepted;
}

/**
 * Generates an "I'm Feeling Lucky" turn entry (1 main word + optional free words/punctuation)
 * obeying the caller's remaining turn budget.
 */
export async function generateLuckyTurn(
  storySoFar: string,
  remainingMain: number,
  remainingFree: number,
): Promise<string[]> {
  if (!isGeminiConfigured()) {
    return buildFallbackLuckyTokens(storySoFar, remainingMain, remainingFree);
  }

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getModelName();
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    `You are playing a lively party game called "Popcorn Remix" where players build a silly, fun story one turn at a time.`,
    storySoFar.trim().length > 0
      ? `Story so far:\n"""\n${storySoFar.trim()}\n"""`
      : `The story has not started yet—you are giving the very first opening turn!`,
    ``,
    `Generate the next player's turn as a JSON array of 1 to ${remainingMain + remainingFree} short string tokens.`,
    `Strict turn budget:`,
    remainingMain > 0
      ? `- Include EXACTLY 1 vivid, creative MAIN word (a noun, action verb, adjective, or adverb — NOT an article, preposition, conjunction, pronoun, or form of "be"/"do").`
      : `- Do NOT include any main words (0 main words left).`,
    `- Include 0 to ${remainingFree} FREE tokens (articles like a/the, prepositions like in/to/with, conjunctions like and/but, pronouns like he/she/they/it, forms of be/do like is/was/did, OR standalone punctuation like ".", "!", "?", ",").`,
    `- Free tokens may go BEFORE or AFTER the main word (for example: ["the", "flamingo", "!"], [".", "Suddenly", "she"], ["juggled", "a"], or ["raccoon"]).`,
    `- Make it grammatical, witty, and fun to continue from!`,
    `- Return ONLY a valid JSON array of strings, with NO markdown fences and NO extra explanation.`,
  ].join('\n');

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 1.15,
          maxOutputTokens: 120,
        },
      });

      const raw = (response.text ?? '').trim();
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed)) {
        throw new SyntaxError('Expected JSON array of tokens');
      }
      const strings = parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      const valid = filterTokensToBudget(strings, remainingMain, remainingFree);

      // Ensure we got at least 1 main word if remainingMain > 0
      const hasMain = valid.some((t) => !isStandalonePunctuation(t) && !isWordFree(t));
      if (valid.length > 0 && (remainingMain === 0 || hasMain)) {
        return valid;
      }
      throw new Error('Model response did not include a valid main word');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts && isJsonError(err)) {
        console.warn(`[gemini-lucky] Attempt ${attempt}/${maxAttempts} JSON error (${msg}); retrying...`);
        await delay(250 * attempt);
        continue;
      }
      console.warn(`[gemini-lucky] Falling back to built-in lucky word (${msg})`);
      break;
    }
  }

  return buildFallbackLuckyTokens(storySoFar, remainingMain, remainingFree);
}
