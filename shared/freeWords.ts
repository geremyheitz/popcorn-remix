export const MAX_FREE_WORDS_PER_TURN = 2;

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

export const FREE_WORD_SET: ReadonlySet<string> = new Set([
  ...ARTICLES,
  ...CONJUNCTIONS,
  ...PREPOSITIONS,
  ...SIMPLE_VERBS,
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
  'in',
  'on',
  'to',
  'of',
  'with',
  'for',
  'at',
  'from',
  'into',
  'over',
  'under',
  'because',
] as const;

export const LEADING_CLOSE_PUNCTUATION = ['.', '!', '?', ','] as const;
export const LEADING_OPEN_PUNCTUATION = ['"', '(', '—', '...'] as const;
export const TRAILING_PUNCTUATION = ['.', '!', '?', ',', '...', '"', ')'] as const;

export interface ParsedWordSubmission {
  /** Leading sentence/clause punctuation (. ! ? , ; :) to attach to the previous word */
  attachToPrevious: string;
  /** The word token itself (including any opening punctuation like " ( — and trailing punctuation) */
  wordToken: string;
  /** Core alphabetic word stripped of surrounding punctuation */
  coreWord: string;
  /** Whether the core word is an article, conjunction, preposition, or simple be/do verb */
  isFreeWord: boolean;
  /** Whether the word token ends with sentence-ending punctuation (. ! ?) */
  endsSentence: boolean;
  /** Whether submitting this word continues the player's turn */
  continuesTurn: boolean;
}

/**
 * Parses a single-word turn submission with smart leading/trailing punctuation:
 * - Leading `. ! ? , ; :` (when a previous word exists) detaches to close the previous word.
 * - Leading `" ' ( — ... ¡ ¿` stays attached to the front of the new word.
 * - Free words (articles, prepositions, conjunctions, and forms of "be"/"do") continue the
 *   turn up to MAX_FREE_WORDS_PER_TURN unless sentence-ending punctuation (. ! ?) is present.
 */
export function parseWordSubmission(
  rawInput: string,
  hasPreviousWord: boolean,
  freeWordsUsedThisTurn: number,
): ParsedWordSubmission | null {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let attachToPrevious = '';
  let wordToken = trimmed;

  if (hasPreviousWord) {
    // Only peel off leading close-previous punctuation (`. ! ? , ; :`), NOT leading ellipsis `...`
    // unless followed by word text and explicitly intended; keep `...` as an opening pause on the new word.
    const closeMatch = wordToken.match(/^([.,!?;:]+)(.+)$/);
    if (closeMatch && !closeMatch[1].startsWith('..')) {
      attachToPrevious = closeMatch[1];
      wordToken = closeMatch[2];
    }
  }

  // Extract alphabetic core (allowing internal apostrophes/hyphens like "didn't" or "well-known")
  const coreMatch = wordToken.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/);
  const coreWord = coreMatch ? coreMatch[0] : '';
  const normalizedCore = coreWord.toLowerCase().replace(/’/g, "'");
  const isFreeWord = normalizedCore.length > 0 && FREE_WORD_SET.has(normalizedCore);
  const endsSentence = /[.!?]["'”’)\]]*$/.test(wordToken);
  const continuesTurn =
    isFreeWord && freeWordsUsedThisTurn < MAX_FREE_WORDS_PER_TURN && !endsSentence;

  return {
    attachToPrevious,
    wordToken,
    coreWord,
    isFreeWord,
    endsSentence,
    continuesTurn,
  };
}
