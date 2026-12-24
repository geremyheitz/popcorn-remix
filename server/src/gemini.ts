import { GoogleGenAI } from '@google/genai';
import type { Genre } from '../../shared/genres.js';

export interface StreamCallbacks {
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
  return process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
}

function buildDemoStory(promptText: string, genre: Genre): { title: string; body: string } {
  const cleaned = promptText.trim().replace(/\s+/g, ' ');
  const snippet = cleaned.length > 0 ? cleaned : 'A mysterious bucket of popcorn appeared at midnight.';
  const words = cleaned.split(/\s+/).filter(Boolean);
  const stopWords = new Set([
    'about',
    'after',
    'again',
    'always',
    'before',
    'could',
    'every',
    'everybody',
    'everyone',
    'never',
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
  const focalWord = picked[0].toUpperCase() + picked.slice(1).toLowerCase();

  const templates: Record<string, { title: string; paragraphs: string[] }> = {
    noir: {
      title: `The Case of the Midnight ${focalWord}`,
      paragraphs: [
        `Rain hammered my office window like a nervous informant looking for a deal. The neon sign across the street buzzed crimson when the whole mess started with one impossible rumor: "${snippet}" In this city, stories that strange only end two ways—empty pockets or a long night down at the precinct.`,
        `I grabbed my trench coat and followed the trail past three smoky jazz clubs and a bakery that had no business being open at two in the morning. Every witness gave me the same sideways glance whenever I mentioned the ${focalWord.toLowerCase()}. Somebody powerful wanted the truth buried under a mountain of buttered alibis.`,
        `By dawn, the fog lifted just enough to show who was really pulling the strings. I flicked my fedora, closed the case file, and smiled into the gray morning. The city never sleeps—especially not when a story this wild hits the streets.`,
      ],
    },
    'space-opera': {
      title: `Chronicles of the ${focalWord} Nebula`,
      paragraphs: [
        `Klaxons wailed across the bridge of the starship Halcyon as the holographic starchart flickered to life. Out near the outer rim, deep-space scanners had intercepted a transmission that defied every law of galactic physics: "${snippet}" Captain Vega leaned over the console, jaw set. "Prep the hyperdrive. If that signal is real, the entire sector is in for a bumpy ride."`,
        `Three parsecs later, their hull skimmed past twin violet suns while rogue drones swarmed like metallic locusts. Chief Engineer Sol rerouted auxiliary power through the ${focalWord.toLowerCase()} array, sparks showering the deck as the ship banked impossibly hard through an asteroid trench.`,
        `When the dust finally settled over the starfield, the crew watched in stunned silence as a golden wormhole bloomed ahead. Somewhere across the galaxy, a brand-new legend had just been broadcast on every frequency.`,
      ],
    },
    'gothic-horror': {
      title: `The Haunting of ${focalWord} Manor`,
      paragraphs: [
        `A bitter wind rattled the leaded glass of Blackwood Manor as thunder rolled across the moors. On the dusty parlor table lay a yellowed journal opened to a single, trembling inscription: "${snippet}" The candelabra flickered—once, twice—though every door had been bolted since sundown.`,
        `Footsteps echoed down the portrait gallery, unhurried and impossibly light. Beneath the grand staircase, something stirred around the heirloom ${focalWord.toLowerCase()}, humming a lullaby no living soul had sung in two hundred years.`,
        `At the stroke of midnight, the grand clock chimed thirteen. The shadows bowed politely, the hearth blazed emerald green, and the house settled back into silence—patiently waiting for its next curious guest.`,
      ],
    },
    'rom-com': {
      title: `Love, Chaos, and One ${focalWord}`,
      paragraphs: [
        `It was supposed to be a totally normal Tuesday in Manhattan—just an overpriced oat latte, a runaway umbrella, and zero emotional complications. Instead, fate collided at the crosswalk with the exact kind of absurd energy you can only sum up as: "${snippet}"`,
        `Naturally, there was an immediate mix-up involving a borrowed sweater, a very opinionated best friend, and a high-stakes bet over the ${focalWord.toLowerCase()}. By Friday evening, half the neighborhood coffee shop was rooting for them while pretending to read newspapers.`,
        `In the pouring rain outside Terminal 4, someone finally dropped their suitcase and laughed until they couldn't breathe. It wasn't the plan either of them had written down—which, of course, made it the best ending of all.`,
      ],
    },
    'high-fantasy': {
      title: `The Prophecy of the ${focalWord}`,
      paragraphs: [
        `Long ago, the Elder Scribes of Valoria etched a baffling verse upon the silver stones of the citadel: "${snippet}" For seven centuries, wizards argued over what the omen could possibly mean—until the morning a reluctant tavern keeper stumbled straight into it.`,
        `Armed with a crooked map, a sarcastic talking lantern, and the legendary ${focalWord.toLowerCase()}, the fellowship crossed the Whispering Marsh and struck a bargain with an unusually polite dragon.`,
        `When the sun broke over the crystal peaks, the ancient curse unraveled in a shower of golden sparks. Bards still sing of that improbable quest in every warm tavern from the coast to the mountains.`,
      ],
    },
    'wild-west': {
      title: `Showdown at ${focalWord} Gulch`,
      paragraphs: [
        `High noon sat heavy over Dusty Creek, and even the tumbleweeds had the good sense to stay out of the street. Word had ridden into town faster than a stagecoach: "${snippet}" The piano player inside the Last Chance Saloon hit one sour chord and ducked behind the bar.`,
        `Out on the boardwalk, spurs jingled like pocket change in a thunderstorm. Nobody blinked as the stranger tipped their hat toward the ${focalWord.toLowerCase()}, eyes narrowed against the desert glare.`,
        `One heartbeat later, the standoff ended not with smoke, but with the wildest round of applause the territory had ever heard. By sunset, folks were already swearing they'd seen it coming from a mile away.`,
      ],
    },
    'nature-doc': {
      title: `Secret Life of the Wild ${focalWord}`,
      paragraphs: [
        `Here, on the sun-dappled edge of the urban savanna, we witness a phenomenon rarely captured on film. Quietly, almost imperceptibly, a remarkable sequence begins to unfold: "${snippet}"`,
        `Observe the extraordinary determination on display. Against all ecological probability, the creatures rally around the ${focalWord.toLowerCase()}—a bold ritual that baffled field biologists for decades, yet somehow succeeds through sheer chaotic confidence.`,
        `As twilight settles across the canopy, calm returns to the clearing. Nature, it seems, always finds a delightfully ridiculous way.`,
      ],
    },
    cyberpunk: {
      title: `Neon Protocol: ${focalWord}`,
      paragraphs: [
        `Holographic koi fish drifted through the acid drizzle above Sector 9 as encrypted chatter lit up my optical HUD. The job briefing was five seconds long and smelled like pure trouble: "${snippet}"`,
        `We jacked into the megacorp mainframe from the back of a noodle van, dodging ice-breakers while my partner hotwired the ${focalWord.toLowerCase()} with two seconds left on the security sweep. Neon reflected off chrome knuckles as the vault door hissed open.`,
        `Ten minutes later we were ghosting across the monorail roof, pockets full of clean credits and a legendary story already trending across every underground net-board in the city.`,
      ],
    },
    pirate: {
      title: `Curse of the ${focalWord} Brigantine`,
      paragraphs: [
        `Blistering barnacles and a gale from the starboard bow! The crew of the Salty Gull barely had time to hoist the mainsail when the lookout bellowed a tale wilder than any sea monster: "${snippet}"`,
        `Captain Barnaby slammed a weathered compass onto the map table and swore by his finest boots that the secret lay with the ${focalWord.toLowerCase()}. Cannons boomed, parrots heckled from the rigging, and three rival buccaneers tripped over their own treasure chests.`,
        `When the tide rolled calm at sunrise, the crew split the glittering loot and raised mugs of ginger brew to the finest misadventure ever charted on the seven seas.`,
      ],
    },
    'soap-opera': {
      title: `As the ${focalWord} Turns`,
      paragraphs: [
        `A crystal champagne flute shattered on the marble staircase of the Sterling Mansion. Every head turned in synchronized slow-motion as the envelope was torn open to reveal the scandalous truth: "${snippet}"`,
        `"Impossible!" gasped Victoria, clutching her pearls as the camera zoomed dramatically onto the ${focalWord.toLowerCase()}. "Not since my long-lost identical twin returned from Monaco with a fake French accent have I witnessed such betrayal!"`,
        `Just as the butler reached for the chandelier switch, the front doors swung wide—revealing someone nobody had seen since Season Four. Tune in tomorrow for the shocking conclusion!`,
      ],
    },
    'true-crime': {
      title: `Episode 7: The ${focalWord} Disappearance`,
      paragraphs: [
        `If you drive forty minutes past the last highway exit, you'll find a quiet town where everybody knows everybody—and nobody can explain what happened on the night of October twelfth. According to three separate eyewitnesses, it all started like this: "${snippet}"`,
        `For months, investigators circled the same baffling clue: the ${focalWord.toLowerCase()}. Security footage from the corner laundromat had a missing four-minute gap, and the town mayor's alibi involved an suspiciously specific casserole.`,
        `Then, last Tuesday, an anonymous tip landed in our inbox—and suddenly every single puzzle piece snapped into place in a way no listener could have predicted.`,
      ],
    },
    'fairy-tale': {
      title: `The Tale of the Enchanted ${focalWord}`,
      paragraphs: [
        `Once upon a time, in a kingdom tucked neatly between two crooked hills, a peculiar rumor fluttered from chimney to chimney: "${snippet}" Even the royal baker paused mid-frosting, for everyone knew that strange beginnings always summoned grand magic.`,
        `Before the moon rose thrice, a clever hedgehog in a velvet waistcoat struck a deal involving the ${focalWord.toLowerCase()}, turning a minor palace predicament into a whirlwind parade of talking teapots and runaway clouds.`,
        `By morning, every spell had settled into laughter, the kingdom threw a three-day banquet, and everyone learned the most important lesson of all: never underestimate a single unexpected word.`,
      ],
    },
  };

  const chosen = templates[genre.id] ?? {
    title: `The ${genre.name} of ${focalWord}`,
    paragraphs: [
      `Nobody expected a single round of words to spiral into something unforgettable, yet here it was: "${snippet}"`,
      `Within moments, the entire scene shifted into pure ${genre.name.toLowerCase()} territory, pulling every curious detail around the ${focalWord.toLowerCase()} into an unstoppable chain reaction.`,
      `By the final beat, the improbable had turned iconic—proof that the best stories are always the ones nobody could have planned alone.`,
    ],
  };

  return {
    title: chosen.title,
    body: chosen.paragraphs.join('\n\n'),
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function streamDemoStory(
  promptText: string,
  genre: Genre,
  callbacks: StreamCallbacks,
  shouldAbort: () => boolean,
): Promise<StreamResult> {
  const { title, body } = buildDemoStory(promptText, genre);
  callbacks.onTitle(title);

  // Stream in lively, natural-feeling phrases so the reveal feels theatrical.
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

  try {
    const ai = new GoogleGenAI({ apiKey });

    const prompt = [
      `You are the master storyteller for a lively party game called "Popcorn Remix".`,
      `A group of friends just created a chaotic 1-word-at-a-time popcorn story together:`,
      `"""`,
      promptText,
      `"""`,
      ``,
      `Your job: Remix this into an entertaining, punchy short story in the genre: **${genre.name}** (${genre.tagline}).`,
      `Style direction: ${genre.stylePrompt}`,
      ``,
      `Rules:`,
      `1. First line MUST be exactly: TITLE: <a clever, punchy title in this genre>`,
      `2. Follow with a blank line, then write 2 to 4 vivid paragraphs (~180 to 280 words total).`,
      `3. Faithfully weave in the weird characters, objects, and twists from the players' 1-word story—don't ignore their goofy ideas, elevate them!`,
      `4. Keep the tone fun, lively, and party-friendly (PG-13), with a memorable ending line.`,
      `5. Do not include markdown headings, bullet lists, or commentary outside the title and story paragraphs.`,
    ].join('\n');

    const responseStream = await ai.models.generateContentStream({
      model,
      contents: prompt,
      config: {
        temperature: 1.0,
        maxOutputTokens: 700,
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
            const extracted = firstLine.replace(/^TITLE\s*:/i, '').trim().replace(/^["']|["']$/g, '');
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
            // Model skipped the TITLE prefix; treat all text as story body.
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
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini request failed';
    console.error('[gemini] Falling back to demo storyteller:', message);
    const fallback = await streamDemoStory(promptText, genre, callbacks, shouldAbort);
    return {
      ...fallback,
      error: `Live Gemini call failed (${message}); showed built-in Demo Storyteller instead.`,
    };
  }
}
