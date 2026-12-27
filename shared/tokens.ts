export type TokenKind = 'word' | 'punctuation';
export type PunctuationAttach = 'prev' | 'next';

export interface ParsedToken {
  text: string;
  kind: TokenKind;
  attach?: PunctuationAttach;
}

export interface ParsedTurnSubmission {
  tokens: ParsedToken[];
  count: number;
  isValid: boolean;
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

export function resolvePunctuationAttach(
  mark: string,
  hasPreviousWord: boolean,
  hasOpenDoubleQuote: boolean,
  positionRelativeToWord: 'standalone' | 'before-word' | 'after-word',
): PunctuationAttach {
  if (positionRelativeToWord === 'before-word') {
    if (CLOSING_PUNCT_SET.has(mark) && hasPreviousWord) return 'prev';
    return 'next';
  }
  if (positionRelativeToWord === 'after-word') {
    return 'prev';
  }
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

function splitChunkIntoTokens(
  chunk: string,
  hasPreviousWord: boolean,
  hasOpenDoubleQuote: boolean,
): { tokens: ParsedToken[]; nextOpenQuote: boolean } {
  const trimmed = chunk.trim();
  if (!trimmed) return { tokens: [], nextOpenQuote: hasOpenDoubleQuote };

  if (isStandalonePunctuation(trimmed)) {
    const attach = resolvePunctuationAttach(
      trimmed,
      hasPreviousWord,
      hasOpenDoubleQuote,
      'standalone',
    );
    const nextOpenQuote = trimmed === '"' ? !hasOpenDoubleQuote : hasOpenDoubleQuote;
    return {
      tokens: [{ text: trimmed, kind: 'punctuation', attach }],
      nextOpenQuote,
    };
  }

  let remaining = trimmed;
  const leadingMarks: string[] = [];
  const trailingMarks: string[] = [];

  while (remaining.length > 0) {
    const leadMatch = remaining.match(/^(\.\.\.|!\?|\?!|--|[.,!?;:"'()[\]—–¡¿“”‘’])(.+)$/);
    if (!leadMatch) break;
    leadingMarks.push(leadMatch[1]);
    remaining = leadMatch[2];
  }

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
      const attach = resolvePunctuationAttach(
        remaining,
        runningHasPrev,
        runningOpenQuote,
        'standalone',
      );
      if (remaining === '"') runningOpenQuote = !runningOpenQuote;
      tokens.push({ text: remaining, kind: 'punctuation', attach });
    } else {
      tokens.push({ text: remaining, kind: 'word' });
    }
    runningHasPrev = true;
  }

  for (const mark of trailingMarks) {
    const attach = resolvePunctuationAttach(mark, true, runningOpenQuote, 'after-word');
    if (mark === '"') runningOpenQuote = !runningOpenQuote;
    tokens.push({ text: mark, kind: 'punctuation', attach });
  }

  return { tokens, nextOpenQuote: runningOpenQuote };
}

export const DEFAULT_MAX_TOKENS_PER_TURN = 3;
export const MAX_TOKENS_PER_TURN = DEFAULT_MAX_TOKENS_PER_TURN;

/**
 * Parses a single-box turn entry containing words and/or punctuation (spaced or glued).
 * Each word and each punctuation mark counts as 1 token.
 * Pass maxTokensPerTurn = 0 for unlimited tokens per turn.
 * Contractions (e.g. "don't") and hyphenated words (e.g. "ice-cream") count as 1 word.
 */
export function parseTurnInput(
  rawInput: string,
  hasPreviousWord: boolean,
  hasOpenDoubleQuote: boolean,
  maxTokensPerTurn: number = DEFAULT_MAX_TOKENS_PER_TURN,
): ParsedTurnSubmission {
  const trimmed = rawInput.trim();
  const limitLabel =
    maxTokensPerTurn === 0
      ? 'your words'
      : maxTokensPerTurn === 1
        ? '1 word'
        : `1–${maxTokensPerTurn} words`;

  if (!trimmed) {
    return {
      tokens: [],
      count: 0,
      isValid: false,
      error: `Type ${limitLabel} (or click Pass to skip your turn).`,
    };
  }

  const chunks = trimmed.split(/\s+/).filter(Boolean);
  const allTokens: ParsedToken[] = [];
  let runningHasPrev = hasPreviousWord;
  let runningOpenQuote = hasOpenDoubleQuote;

  for (const chunk of chunks) {
    const { tokens, nextOpenQuote } = splitChunkIntoTokens(
      chunk,
      runningHasPrev,
      runningOpenQuote,
    );
    for (const tok of tokens) {
      allTokens.push(tok);
      runningHasPrev = true;
    }
    runningOpenQuote = nextOpenQuote;
  }

  const count = allTokens.length;
  if (count === 0) {
    return {
      tokens: [],
      count: 0,
      isValid: false,
      error: `Type ${limitLabel} (or click Pass).`,
    };
  }

  if (maxTokensPerTurn > 0 && count > maxTokensPerTurn) {
    return {
      tokens: allTokens,
      count,
      isValid: false,
      error: `Too many! ${count}/${maxTokensPerTurn} ${
        maxTokensPerTurn === 1 ? 'word' : 'words'
      } (punctuation counts as 1).`,
    };
  }

  return {
    tokens: allTokens,
    count,
    isValid: true,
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

export function countOpenDoubleQuotes(items: ReadonlyArray<{ word: string }>): boolean {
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
  for (let i = items.length - 1; i >= 0; i--) {
    const w = items[i].word;
    if (/^[)"'”’\]]+$/.test(w)) continue;
    return /[.!?]["'”’)\]]*$/.test(w);
  }
  return false;
}

export function formatWordLimitLabel(maxTokensPerTurn: number): string {
  if (maxTokensPerTurn === 0) return 'Unlimited words';
  if (maxTokensPerTurn === 1) return '1 word/turn';
  return `${maxTokensPerTurn} words/turn`;
}
