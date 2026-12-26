export const MAX_FREE_WORDS_PER_TURN = 2;
export const MAX_MAIN_WORDS_PER_TURN = 1;

export const ARTICLES = ['a', 'an', 'the'] as const;

export const CONJUNCTIONS = [
  'and',
  'but',
  'or',
  'nor',
  'for',
  'yet',
  'so',
  'because',
  'although',
  'though',
  'while',
  'whereas',
  'whether',
  'if',
  'unless',
  'until',
  'since',
  'when',
  'whenever',
  'as',
  'than',
  'that',
  'once',
] as const;

export const PREPOSITIONS = [
  'about',
  'above',
  'across',
  'after',
  'against',
  'along',
  'amid',
  'among',
  'around',
  'at',
  'before',
  'behind',
  'below',
  'beneath',
  'beside',
  'besides',
  'between',
  'beyond',
  'by',
  'despite',
  'down',
  'during',
  'except',
  'from',
  'in',
  'inside',
  'into',
  'like',
  'near',
  'of',
  'off',
  'on',
  'onto',
  'out',
  'outside',
  'over',
  'past',
  'per',
  'plus',
  'through',
  'throughout',
  'till',
  'to',
  'toward',
  'towards',
  'under',
  'underneath',
  'unlike',
  'up',
  'upon',
  'via',
  'with',
  'within',
  'without',
] as const;

export const SIMPLE_VERBS = [
  // Forms & tenses of "be"
  'be',
  'am',
  'is',
  'are',
  'was',
  'were',
  'been',
  'being',
  "isn't",
  "aren't",
  "wasn't",
  "weren't",
  // Forms & tenses of "do"
  'do',
  'does',
  'did',
  'done',
  'doing',
  "don't",
  "doesn't",
  "didn't",
] as const;

export const PRONOUNS = [
  'i',
  'me',
  'my',
  'mine',
  'myself',
  'you',
  'your',
  'yours',
  'yourself',
  'yourselves',
  'he',
  'him',
  'his',
  'himself',
  'she',
  'her',
  'hers',
  'herself',
  'it',
  'its',
  'itself',
  'we',
  'us',
  'our',
  'ours',
  'ourselves',
  'they',
  'them',
  'their',
  'theirs',
  'themselves',
  'this',
  'that',
  'these',
  'those',
  'who',
  'whom',
  'whose',
  'which',
  'what',
  'someone',
  'somebody',
  'something',
  'anyone',
  'anybody',
  'anything',
  'everyone',
  'everybody',
  'everything',
  'nobody',
  'nothing',
  'each',
  'either',
  'neither',
  'one',
  'ones',
  'all',
  'both',
  'some',
  'any',
  'none',
  'many',
  'few',
  'several',
  'other',
  'others',
  'another',
  // Common pronoun contractions
  "i'm",
  "you're",
  "he's",
  "she's",
  "it's",
  "we're",
  "they're",
  "i've",
  "you've",
  "we've",
  "they've",
  "i'll",
  "you'll",
  "he'll",
  "she'll",
  "we'll",
  "they'll",
  "i'd",
  "you'd",
  "he'd",
  "she'd",
  "we'd",
  "they'd",
  "that's",
  "there's",
  "what's",
  "who's",
] as const;

export const FREE_WORD_SET: ReadonlySet<string> = new Set([
  ...ARTICLES,
  ...CONJUNCTIONS,
  ...PREPOSITIONS,
  ...SIMPLE_VERBS,
  ...PRONOUNS,
]);

export const QUICK_FREE_WORDS = [
  'the',
  'a',
  'an',
  'and',
  'but',
  'or',
  'is',
  'was',
  'are',
  'were',
  'did',
  'does',
  'he',
  'she',
  'they',
  'it',
  'we',
  'I',
  'in',
  'on',
  'to',
  'of',
  'with',
  'for',
] as const;

export type TokenKind = 'main' | 'free' | 'punctuation';
export type PunctuationAttach = 'prev' | 'next';

export interface ParsedToken {
  text: string;
  kind: TokenKind;
  attach?: PunctuationAttach;
}

export interface TurnBudget {
  mainWordUsed: boolean;
  freeWordsUsed: number;
}

export interface ParsedTurnInput {
  tokens: ParsedToken[];
  mainCount: number;
  freeCount: number;
  exceedsMain: boolean;
  exceedsFree: boolean;
  validForBudget: boolean;
  wouldAutoEndTurn: boolean;
  error?: string;
}

const CLOSING_PUNCT_SET = new Set([
  '.',
  '!',
  '?',
  ',',
  ';',
  ':',
  '...',
  '!?',
  '?!',
  '!!',
  '??',
  ')',
  ']',
  '”',
  '’',
]);

const OPENING_PUNCT_SET = new Set(['(', '[', '—', '--', '¡', '¿', '“', '‘']);

const STANDALONE_PUNCT_REGEX = /^(?:\.\.\.|!\?|\?!|!!|\?\?|--|[.,!?;:"'()[\]—–¡¿“”‘’])$/;

export function isStandalonePunctuation(token: string): boolean {
  return STANDALONE_PUNCT_REGEX.test(token.trim());
}

export function isWordFree(word: string): boolean {
  const normalized = word.toLowerCase().replace(/’/g, "'");
  return normalized.length > 0 && FREE_WORD_SET.has(normalized);
}

/**
 * Determines whether a standalone punctuation mark attaches to the previous word
 * (like `.`, `!`, `?`, `,`, `)`) or opens the next word (like `(`, `—`, opening `"`).
 */
export function resolvePunctuationAttach(
  mark: string,
  hasPreviousWord: boolean,
  hasOpenDoubleQuote: boolean,
  positionRelativeToWord: 'standalone' | 'before-word' | 'after-word',
): PunctuationAttach {
  if (positionRelativeToWord === 'before-word') {
    if (CLOSING_PUNCT_SET.has(mark) && hasPreviousWord) return 'prev';
    if (mark === '"') return 'next';
    return 'next';
  }
  if (positionRelativeToWord === 'after-word') {
    return 'prev';
  }
  // Standalone token
  if (mark === '"') {
    return hasOpenDoubleQuote && hasPreviousWord ? 'prev' : 'next';
  }
  if (mark === '...') {
    return hasPreviousWord ? 'prev' : 'next';
  }
  if (OPENING_PUNCT_SET.has(mark)) return 'next';
  if (CLOSING_PUNCT_SET.has(mark)) return 'prev';
  return hasPreviousWord ? 'prev' : 'next';
}

/**
 * Splits a single-entry user submission (no internal whitespace) into atomic tokens,
 * automatically separating any glued leading/trailing punctuation so punctuation counts
 * as a free word (e.g., `"Charlie.` -> `"`, `Charlie`, `.`).
 */
export function splitSingleEntryTokens(
  rawInput: string,
  hasPreviousWord: boolean,
  hasOpenDoubleQuote: boolean,
): ParsedToken[] | null {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  // Case 1: Pure standalone punctuation (e.g. `.`, `!`, `?`, `,`, `"`, `...`, `!?`)
  if (isStandalonePunctuation(trimmed)) {
    return [
      {
        text: trimmed,
        kind: 'punctuation',
        attach: resolvePunctuationAttach(trimmed, hasPreviousWord, hasOpenDoubleQuote, 'standalone'),
      },
    ];
  }

  // Case 2: Word with optional glued leading and/or trailing punctuation
  let remaining = trimmed;
  const leadingMarks: string[] = [];
  const trailingMarks: string[] = [];

  // Peel leading punctuation tokens (supports multi-char marks like ... or --)
  while (remaining.length > 0) {
    const leadMatch = remaining.match(/^(\.\.\.|!\?|\?!|--|[.,!?;:"'()[\]—–¡¿“”‘’])(.+)$/);
    if (!leadMatch) break;
    // Keep apostrophe if it's part of a contraction like 'tis or '90s? Only peel quotes/punct cleanly.
    leadingMarks.push(leadMatch[1]);
    remaining = leadMatch[2];
  }

  // Peel trailing punctuation tokens
  while (remaining.length > 0) {
    const trailMatch = remaining.match(/^(.+?)(\.\.\.|!\?|\?!|!!|\?\?|[.,!?;:"'()[\]—–“”‘’])$/);
    if (!trailMatch) break;
    trailingMarks.unshift(trailMatch[2]);
    remaining = trailMatch[1];
  }

  const tokens: ParsedToken[] = [];
  let runningOpenQuote = hasOpenDoubleQuote;
  let runningHasPrev = hasPreviousWord;

  for (const mark of leadingMarks) {
    const attach = resolvePunctuationAttach(mark, runningHasPrev, runningOpenQuote, 'before-word');
    if (mark === '"') runningOpenQuote = !runningOpenQuote;
    tokens.push({ text: mark, kind: 'punctuation', attach });
    runningHasPrev = true;
  }

  if (remaining.length > 0) {
    if (isStandalonePunctuation(remaining)) {
      const attach = resolvePunctuationAttach(remaining, runningHasPrev, runningOpenQuote, 'standalone');
      if (remaining === '"') runningOpenQuote = !runningOpenQuote;
      tokens.push({ text: remaining, kind: 'punctuation', attach });
    } else {
      const kind: TokenKind = isWordFree(remaining) ? 'free' : 'main';
      tokens.push({ text: remaining, kind });
    }
    runningHasPrev = true;
  }

  for (const mark of trailingMarks) {
    const attach = resolvePunctuationAttach(mark, true, runningOpenQuote, 'after-word');
    if (mark === '"') runningOpenQuote = !runningOpenQuote;
    tokens.push({ text: mark, kind: 'punctuation', attach });
  }

  return tokens.length > 0 ? tokens : null;
}

export function evaluateTurnInput(
  rawInput: string,
  hasPreviousWord: boolean,
  hasOpenDoubleQuote: boolean,
  budget: TurnBudget,
): ParsedTurnInput | null {
  const tokens = splitSingleEntryTokens(rawInput, hasPreviousWord, hasOpenDoubleQuote);
  if (!tokens) return null;

  let mainCount = 0;
  let freeCount = 0;
  for (const tok of tokens) {
    if (tok.kind === 'main') mainCount += 1;
    else freeCount += 1;
  }

  const remainingMain = budget.mainWordUsed ? 0 : MAX_MAIN_WORDS_PER_TURN;
  const remainingFree = Math.max(0, MAX_FREE_WORDS_PER_TURN - budget.freeWordsUsed);

  const exceedsMain = mainCount > remainingMain;
  const exceedsFree = freeCount > remainingFree;
  const validForBudget = !exceedsMain && !exceedsFree;

  let error: string | undefined;
  if (exceedsMain) {
    error =
      remainingFree > 0
        ? `Main word already used this turn! Add up to ${remainingFree} free ${
            remainingFree === 1 ? 'word' : 'words'
          }/punctuation or click End Turn.`
        : 'Main word already used this turn! Click End Turn to pass.';
  } else if (exceedsFree) {
    if (remainingFree === 0) {
      error = budget.mainWordUsed
        ? 'No free words left this turn—click End Turn!'
        : 'All 2 free words used (punctuation counts as a free word)—now enter your main word!';
    } else {
      error = `Only ${remainingFree} free ${
        remainingFree === 1 ? 'word' : 'words'
      } left this turn (punctuation counts as a free word).`;
    }
  }

  const nextMainUsed = budget.mainWordUsed || mainCount > 0;
  const nextFreeUsed = budget.freeWordsUsed + freeCount;
  const wouldAutoEndTurn = validForBudget && nextMainUsed && nextFreeUsed >= MAX_FREE_WORDS_PER_TURN;

  return {
    tokens,
    mainCount,
    freeCount,
    exceedsMain,
    exceedsFree,
    validForBudget,
    wouldAutoEndTurn,
    error,
  };
}

/**
 * Formats an ordered list of words/punctuation tokens into natural English spacing.
 */
export function formatTokenList(
  items: ReadonlyArray<{ word: string; attach?: PunctuationAttach }>,
): string {
  let out = '';
  let glueNext = false;

  for (const item of items) {
    if (!out) {
      out = item.word;
    } else if (item.attach === 'prev' || glueNext) {
      out += item.word;
    } else {
      out += ` ${item.word}`;
    }
    glueNext = item.attach === 'next';
  }
  return out;
}

export function countOpenDoubleQuotes(
  items: ReadonlyArray<{ word: string }>,
): boolean {
  let count = 0;
  for (const item of items) {
    for (const ch of item.word) {
      if (ch === '"') count += 1;
    }
  }
  return count % 2 === 1;
}

export function storyEndsSentence(
  items: ReadonlyArray<{ word: string; attach?: PunctuationAttach }>,
): boolean {
  if (items.length === 0) return true;
  // Walk backwards past any closing quotes/parens to see if the sentence ended with . ! ?
  for (let i = items.length - 1; i >= 0; i--) {
    const w = items[i].word;
    if (/^[)"'”’\]]+$/.test(w)) continue;
    return /[.!?]["'”’)\]]*$/.test(w);
  }
  return false;
}
