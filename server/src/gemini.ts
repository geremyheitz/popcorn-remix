import { GoogleGenAI } from '@google/genai';
import type { Genre } from '../../shared/genres.js';
import { MAX_TOKENS_PER_TURN, parseTurnInput } from '../../shared/tokens.js';
import type { GradeLevel } from '../../shared/types.js';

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

export interface MoviePosterInput {
  title: string;
  body: string;
  promptText: string;
  genre: Genre;
  gradeLevel: GradeLevel;
  authorNames: string[];
}

export interface MoviePosterResult {
  posterUrl: string;
  posterKind: 'raster' | 'vector';
  posterNote?: string;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getModelName(): string {
  return process.env.GEMINI_MODEL?.trim() || 'models/gemini-3.5-flash-lite';
}

function getImageModelName(): string {
  return process.env.GEMINI_IMAGE_MODEL?.trim() || 'models/gemini-3.1-flash-image';
}

function isJsonError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /json|unexpected end|unexpected token|incomplete json/i.test(msg);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getGradeLevelGuidance(gradeLevel: GradeLevel): string {
  switch (gradeLevel) {
    case 'elementary':
      return (
        'Target reading level: 4th Grade (ages 9–10, G-rated). ' +
        'Write with short, simple, easy-to-read sentences (mostly 8–14 words each) and everyday 4th-grade vocabulary—' +
        'strictly avoid advanced, literary, or multi-syllable adult words, complex clauses, or dense metaphors. ' +
        'Keep the storytelling super clear, fun, silly, and completely kid-friendly so a 4th grader can easily read it out loud.'
      );
    case 'teen':
      return (
        'Target reading level: 8th Grade (ages 13–14, PG/PG-13). ' +
        'Write at a clear, approachable 8th-grade reading level with everyday teen vocabulary, crisp sentences, ' +
        'snappy dialogue, and fun energy—avoid overly dense adult literary prose or obscure vocabulary.'
      );
    case 'adult':
    default:
      return (
        'Target reading level: Adult. ' +
        'Use sharp, witty, vivid literary/cinematic prose with rich vocabulary, clever subtext, and mature party-game humor ' +
        '(keep it entertaining and non-graphic).'
      );
  }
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
  gradeLevel: GradeLevel,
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
    `A group of friends built this short popcorn story together:`,
    `"""`,
    promptText,
    `"""`,
    ``,
    `Your job: DIRECTLY EXPAND their exact story into a vivid, entertaining short story written in the genre: **${genre.name}** (${genre.tagline}).`,
    `Style direction: ${genre.stylePrompt}`,
    `Reading & content level: ${getGradeLevelGuidance(gradeLevel)}`,
    ``,
    `CRITICAL STORYTELLING RULES:`,
    `1. First line MUST be exactly: TITLE: <a clever, punchy title grounded in the players' story and this genre>`,
    `2. Follow with a blank line, then write 2 to 4 vivid paragraphs (~200 to 320 words total).`,
    `3. EXPAND THE PLAYERS' ACTUAL STORY DIRECTLY: Keep the players' exact characters, objects, actions, and plot events as the real, literal center of the story. Flesh out the setting, sensory details, character motivations, dialogue, comedic or dramatic escalation, and a satisfying climax and ending that naturally grows out of what they wrote.`,
    `4. DO NOT use a framing story or meta-device! NEVER say "someone heard a rumor that...", "a detective read a journal entry...", "a signal was intercepted...", "word spread through town...", or put the players' prompt inside quotation marks as a story-within-a-story. Jump straight into narrating THEIR events as actually happening.`,
    `5. Embrace every goofy, surreal, or chaotic word the players added—commit to their exact plot wholeheartedly in the voice of ${genre.name}.`,
    `6. Match the requested reading & content level (${gradeLevel}) closely, and finish with a memorable final line.`,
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

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapPosterText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) lines.length = maxLines;
  return lines;
}

function sanitizeSceneSvg(rawSvg: string): string | null {
  const cleaned = rawSvg
    .replace(/```(?:svg|xml|html)?\s*/gi, '')
    .replace(/\s*```/g, '')
    .trim();

  // Reject dangerous tags or event handlers / external links
  if (
    /<(script|style|foreignobject|iframe|object|embed|image|use|a)\b/i.test(cleaned) ||
    /\bon[a-z]+\s*=/i.test(cleaned) ||
    /javascript:|https?:|data:/i.test(cleaned)
  ) {
    return null;
  }

  // Extract inner content if wrapped in <svg ...>...</svg>
  const svgInnerMatch = cleaned.match(/<svg[^>]*>([\s\S]*)<\/svg>/i);
  const inner = (svgInnerMatch ? svgInnerMatch[1] : cleaned).trim();

  // Must contain at least two vector drawing shapes
  const shapeMatches = inner.match(/<(path|circle|ellipse|rect|polygon|polyline|line)\b/gi);
  if (!shapeMatches || shapeMatches.length < 2 || inner.length > 14_000) {
    return null;
  }
  return inner;
}

function buildFallbackSceneArtwork(genre: Genre): string {
  // Dramatic stylized theatrical sunburst & silhouette artwork as guaranteed fallback
  return `
    <defs>
      <radialGradient id="fbGlow" cx="50%" cy="46%" r="55%">
        <stop offset="0%" stop-color="#FFD23F" stop-opacity="0.95"/>
        <stop offset="55%" stop-color="${genre.color}" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#141320" stop-opacity="1"/>
      </radialGradient>
    </defs>
    <rect width="380" height="280" fill="url(#fbGlow)"/>
    <g opacity="0.22" fill="#FFFDF7">
      <polygon points="190,140 0,0 70,0"/>
      <polygon points="190,140 150,0 230,0"/>
      <polygon points="190,140 310,0 380,0"/>
      <polygon points="190,140 380,90 380,170"/>
      <polygon points="190,140 380,250 310,280"/>
      <polygon points="190,140 230,280 150,280"/>
      <polygon points="190,140 70,280 0,250"/>
      <polygon points="190,140 0,170 0,90"/>
    </g>
    <circle cx="190" cy="138" r="72" fill="#FFFDF7" fill-opacity="0.16" stroke="#FFD23F" stroke-width="3"/>
    <circle cx="190" cy="138" r="54" fill="#1C1B29" stroke="#FFFDF7" stroke-width="2.5"/>
    <path d="M40 250 Q190 198 340 250 L380 280 L0 280 Z" fill="#141320" opacity="0.85"/>
    <circle cx="62" cy="48" r="4" fill="#FFFDF7" opacity="0.85"/>
    <circle cx="322" cy="56" r="5" fill="#FFD23F" opacity="0.9"/>
    <circle cx="96" cy="84" r="2.5" fill="#FFFDF7" opacity="0.7"/>
    <circle cx="294" cy="96" r="3" fill="#FFFDF7" opacity="0.7"/>
  `;
}

function composeTheatricalPosterSvg(
  input: MoviePosterInput,
  tagline: string,
  sceneInnerSvg: string,
  showCenterEmoji: boolean,
): string {
  const titleLines = wrapPosterText(input.title.toUpperCase(), 17, 3);
  const taglineLines = wrapPosterText(tagline, 38, 2);
  const authors =
    input.authorNames.length > 0
      ? input.authorNames.slice(0, 6).join(' · ').toUpperCase()
      : 'THE POPCORN CIRCLE';
  const ratingLabel =
    input.gradeLevel === 'elementary'
      ? 'RATED G · ELEMENTARY'
      : input.gradeLevel === 'teen'
        ? 'RATED PG-13 · TEEN'
        : 'ADULT FEATURE';

  const titleFontSize = titleLines.some((l) => l.length > 14) ? 34 : 40;
  const titleStartY = titleLines.length === 1 ? 470 : titleLines.length === 2 ? 454 : 438;
  const titleLineHeight = titleFontSize + 6;
  const taglineY = titleStartY + titleLines.length * titleLineHeight + 18;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 720" width="480" height="720">
  <defs>
    <linearGradient id="posterBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#191826"/>
      <stop offset="48%" stop-color="${escapeXml(input.genre.color)}"/>
      <stop offset="100%" stop-color="#12111D"/>
    </linearGradient>
    <clipPath id="artFrameClip">
      <rect x="50" y="96" width="380" height="280" rx="14"/>
    </clipPath>
  </defs>

  <rect width="480" height="720" fill="url(#posterBg)"/>
  <rect x="14" y="14" width="452" height="692" rx="18" fill="none" stroke="#FFD23F" stroke-width="3" opacity="0.9"/>
  <rect x="22" y="22" width="436" height="676" rx="13" fill="none" stroke="#FFFDF7" stroke-width="1.2" opacity="0.35"/>

  <!-- Top Marquee -->
  <text x="240" y="54" text-anchor="middle" fill="#FFD23F" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="800" letter-spacing="3.5">POPCORN REMIX PICTURES PRESENTS</text>
  <text x="240" y="76" text-anchor="middle" fill="#FFFDF7" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" letter-spacing="2" opacity="0.92">${escapeXml(input.genre.emoji)}  ${escapeXml(input.genre.name.toUpperCase())}</text>

  <!-- Central Illustrated Scene Frame -->
  <rect x="46" y="92" width="388" height="288" rx="17" fill="#12111D" stroke="#FFD23F" stroke-width="3"/>
  <g clip-path="url(#artFrameClip)" transform="translate(50, 96)">
    ${sceneInnerSvg}
    ${
      showCenterEmoji
        ? `<text x="190" y="144" text-anchor="middle" dominant-baseline="central" font-size="56">${escapeXml(input.genre.emoji)}</text>`
        : ''
    }
  </g>

  <!-- Decorative Divider -->
  <line x1="64" y1="402" x2="416" y2="402" stroke="#FFD23F" stroke-width="1.5" opacity="0.6"/>
  <circle cx="240" cy="402" r="5" fill="#FFD23F"/>

  <!-- Movie Title -->
  ${titleLines
    .map(
      (line, idx) =>
        `<text x="240" y="${titleStartY + idx * titleLineHeight}" text-anchor="middle" fill="#FFFDF7" font-family="Georgia, 'Times New Roman', serif" font-size="${titleFontSize}" font-weight="700" letter-spacing="0.5">${escapeXml(line)}</text>`,
    )
    .join('\n  ')}

  <!-- Tagline -->
  ${taglineLines
    .map(
      (line, idx) =>
        `<text x="240" y="${taglineY + idx * 20}" text-anchor="middle" fill="#FFE69A" font-family="Georgia, serif" font-style="italic" font-size="15" font-weight="500">${escapeXml(line)}</text>`,
    )
    .join('\n  ')}

  <!-- Rating Stamp & Billing Block -->
  <rect x="138" y="612" width="204" height="28" rx="14" fill="#12111D" stroke="#FFD23F" stroke-width="1.8"/>
  <text x="240" y="630" text-anchor="middle" fill="#FFD23F" font-family="system-ui, sans-serif" font-size="11.5" font-weight="800" letter-spacing="1.6">${escapeXml(ratingLabel)}</text>

  <text x="240" y="662" text-anchor="middle" fill="#FFFDF7" opacity="0.72" font-family="system-ui, sans-serif" font-size="9.5" font-weight="700" letter-spacing="2">WRITTEN BY</text>
  <text x="240" y="680" text-anchor="middle" fill="#FFFDF7" opacity="0.92" font-family="system-ui, sans-serif" font-size="11.5" font-weight="800" letter-spacing="1.4">${escapeXml(authors.slice(0, 48))}</text>
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

/**
 * Generates a 2:3 Movie Poster for a finished story.
 * 1. Tries Gemini raster image generation (`models/gemini-3.1-flash-image`) first.
 * 2. If raster image quota isn't available on the key, uses `models/gemini-3.5-flash-lite`
 *    to illustrate a bespoke vector scene + tagline inside a theatrical 2:3 poster frame.
 * 3. Falls back cleanly to a genre-themed theatrical poster if offline / Demo Mode.
 */
export async function generateMoviePoster(input: MoviePosterInput): Promise<MoviePosterResult> {
  if (!isGeminiConfigured()) {
    return {
      posterUrl: composeTheatricalPosterSvg(
        input,
        input.genre.tagline,
        buildFallbackSceneArtwork(input.genre),
        true,
      ),
      posterKind: 'vector',
    };
  }

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const ai = new GoogleGenAI({ apiKey });
  let rasterQuotaNote: string | undefined;

  // Step 1: Try live Gemini raster Movie Poster image generation
  try {
    const posterPrompt = [
      `Design a vibrant, cinematic, illustrated theatrical movie poster (vertical 2:3 aspect ratio) for a ${input.genre.name} movie titled "${input.title}".`,
      `Story summary: ${input.body.slice(0, 500)}`,
      `Key plot elements from players: ${input.promptText}`,
      `Audience rating: ${
        input.gradeLevel === 'elementary'
          ? 'G-rated colorful family animated film'
          : input.gradeLevel === 'teen'
            ? 'PG-13 adventurous blockbuster'
            : 'stylish cinematic feature film'
      }.`,
      `Include the title "${input.title}" in bold, legible theatrical movie-poster typography and dynamic artwork depicting the story's exact characters and action.`,
    ].join('\n');

    const imgRes = await ai.models.generateContent({
      model: getImageModelName(),
      contents: posterPrompt,
      config: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: '2:3' },
      },
    });

    const parts = imgRes.candidates?.[0]?.content?.parts ?? [];
    const imgPart = parts.find((p) => p.inlineData?.data);
    if (imgPart?.inlineData?.data) {
      const mimeType = imgPart.inlineData.mimeType || 'image/png';
      return {
        posterUrl: `data:${mimeType};base64,${imgPart.inlineData.data}`,
        posterKind: 'raster',
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[poster] Raster image model unavailable, using AI illustrated poster:', msg.slice(0, 180));
    if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
      rasterQuotaNote =
        'AI-illustrated poster (enable image quota/billing in Google AI Studio for photorealistic Gemini posters).';
    }
  }

  // Step 2: Use models/gemini-3.5-flash-lite to draw bespoke SVG scene artwork + movie tagline
  try {
    const vectorPrompt = [
      `You are a retro theatrical movie-poster illustrator (like Saul Bass / Pixar concept posters).`,
      `Create a vivid, recognizable flat-vector SVG scene illustration (for a 380x280 canvas) AND a punchy 1-sentence movie tagline for this ${input.genre.name} story:`,
      `Title: "${input.title}"`,
      `Story: ${input.body.slice(0, 600)}`,
      ``,
      `Return ONLY valid JSON with two keys:`,
      `{`,
      `  "tagline": "short dramatic or hilarious movie poster tagline (max 60 chars)",`,
      `  "sceneSvg": "<rect width='380' height='280' fill='...'/>... (10 to 24 layered SVG shapes: rect, circle, ellipse, path, polygon, line with rich colors depicting the story's characters, objects, and setting inside x:0..380 y:0..280; NO text, NO script, NO external URLs)"`,
      `}`,
      `No markdown fences, JSON only.`,
    ].join('\n');

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const vecRes = await ai.models.generateContent({
          model: getModelName(),
          contents: vectorPrompt,
          config: {
            temperature: 0.9,
            maxOutputTokens: 1400,
          },
        });
        const raw = (vecRes.text ?? '').trim();
        const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const parsed = JSON.parse(cleaned) as { tagline?: string; sceneSvg?: string };
        const safeScene = typeof parsed.sceneSvg === 'string' ? sanitizeSceneSvg(parsed.sceneSvg) : null;
        const tagline =
          typeof parsed.tagline === 'string' && parsed.tagline.trim().length > 0
            ? parsed.tagline.trim().slice(0, 72)
            : input.genre.tagline;

        if (safeScene) {
          return {
            posterUrl: composeTheatricalPosterSvg(input, tagline, safeScene, false),
            posterKind: 'vector',
            posterNote: rasterQuotaNote,
          };
        }
      } catch (e) {
        if (attempt < 2 && isJsonError(e)) {
          await delay(250);
          continue;
        }
      }
    }
  } catch (err) {
    console.warn('[poster] AI vector poster fallback triggered:', err instanceof Error ? err.message : err);
  }

  // Step 3: Guaranteed theatrical poster fallback
  return {
    posterUrl: composeTheatricalPosterSvg(
      input,
      input.genre.tagline,
      buildFallbackSceneArtwork(input.genre),
      true,
    ),
    posterKind: 'vector',
    posterNote: rasterQuotaNote,
  };
}

function buildFallbackLuckyTokens(storySoFar: string, maxTokensPerTurn: number): string[] {
  const trimmed = storySoFar.trim();
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const cap = maxTokensPerTurn === 0 ? 4 : Math.min(maxTokensPerTurn, 5);

  if (cap === 1) {
    const singleWords = trimmed
      ? ['flamingo', 'exploded', 'tacos', 'whispered', 'glitter', 'pancakes', 'sprinted', 'accordion', 'portal', 'wobbled']
      : ['Suddenly', 'Yesterday', 'Captain', 'Midnight', 'Penguins', 'Raccoons'];
    return [pick(singleWords)];
  }

  if (!trimmed) {
    const openers: string[][] = [
      ['Suddenly', 'a', 'raccoon'],
      ['Yesterday', 'Captain', 'Waffles'],
      ['The', 'sleepy', 'flamingo'],
      ['Midnight', 'arrived', '!'],
      ['A', 'sparkling', 'taco'],
      ['Nobody', 'expected', 'penguins'],
    ];
    return pick(openers).slice(0, cap);
  }

  const continuations: string[][] = [
    ['juggled', 'three', 'pancakes'],
    ['exploded', '!', 'Suddenly'],
    ['whispered', 'to', 'the'],
    ['.', 'Then', 'everything'],
    ['sprinted', 'over', 'tacos'],
    ['discovered', 'a', 'portal'],
    ['wobbled', 'dramatically', '!'],
    ['vanished', 'into', 'glitter'],
    ['screamed', ',', '"Wait'],
    ['stole', 'the', 'accordion'],
  ];
  return pick(continuations).slice(0, cap);
}

/**
 * Generates an "I'm Feeling Lucky" turn entry obeying the room's configured word limit
 * (1 word when limit=1, 1..N when limit=N, or 2..5 when unlimited).
 */
export async function generateLuckyTurn(
  storySoFar: string,
  maxTokensPerTurn: number = MAX_TOKENS_PER_TURN,
): Promise<string[]> {
  if (!isGeminiConfigured()) {
    return buildFallbackLuckyTokens(storySoFar, maxTokensPerTurn);
  }

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getModelName();
  const ai = new GoogleGenAI({ apiKey });

  const targetMax = maxTokensPerTurn === 0 ? 5 : Math.min(maxTokensPerTurn, 6);
  const limitRule =
    targetMax === 1
      ? `Generate EXACTLY 1 single creative word as a 1-element JSON array (e.g. ["flamingo"] or ["exploded"]). Do NOT include punctuation.`
      : `Generate a JSON array of 1 to ${targetMax} string tokens (each word AND each standalone punctuation mark like ".", "!", "?", "," counts as 1 token, max ${targetMax} total).`;

  const prompt = [
    `You are playing a lively party game called "Popcorn Remix" where players take turns adding words to a story.`,
    storySoFar.trim().length > 0
      ? `Story so far:\n"""\n${storySoFar.trim()}\n"""`
      : `The story has not started yet—you are giving the very first opening turn!`,
    ``,
    limitRule,
    `Rules:`,
    `- Contractions like "don't" count as 1 word.`,
    targetMax > 1
      ? `- Examples of great turns: ["the", "flamingo", "!"], [".", "Suddenly", "she"], ["juggled", "tacos"].`
      : `- Examples of great 1-word turns: ["flamingo"], ["exploded"], ["glitter"], ["whispered"].`,
    `- Make it grammatical, witty, and fun for the next player to build on!`,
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
          maxOutputTokens: 100,
        },
      });

      const raw = (response.text ?? '').trim();
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed)) {
        throw new SyntaxError('Expected JSON array of tokens');
      }
      const strings = parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      const checked = parseTurnInput(
        strings.join(' '),
        storySoFar.trim().length > 0,
        false,
        0,
      );
      const sliced = checked.tokens.slice(0, targetMax).map((t) => t.text);
      if (sliced.length > 0) {
        return sliced;
      }
      throw new Error('Model returned no usable tokens');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts && isJsonError(err)) {
        console.warn(`[gemini-lucky] Attempt ${attempt}/${maxAttempts} JSON error (${msg}); retrying...`);
        await delay(250 * attempt);
        continue;
      }
      console.warn(`[gemini-lucky] Falling back to built-in lucky turn (${msg})`);
      break;
    }
  }

  return buildFallbackLuckyTokens(storySoFar, maxTokensPerTurn);
}
