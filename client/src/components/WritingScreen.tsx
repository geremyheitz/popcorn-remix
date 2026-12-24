import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Crown, RotateCcw, Send, SkipForward, Sparkles, Vote } from 'lucide-react';
import {
  LEADING_CLOSE_PUNCTUATION,
  LEADING_OPEN_PUNCTUATION,
  QUICK_FREE_WORDS,
  TRAILING_PUNCTUATION,
  parseWordSubmission,
} from '../../../shared/freeWords.js';
import type { RoomState } from '../../../shared/types.js';

interface WritingScreenProps {
  room: RoomState;
  playerId: string;
  actionError: string | null;
  onSubmitWord: (word: string) => void;
  onToggleRemixVote: () => void;
  onTriggerRemix: () => void;
  onSkipTurn: () => void;
  onUndoWord: () => void;
}

export function WritingScreen({
  room,
  playerId,
  actionError,
  onSubmitWord,
  onToggleRemixVote,
  onTriggerRemix,
  onSkipTurn,
  onUndoWord,
}: WritingScreenProps) {
  const [word, setWord] = useState('');
  const [localHint, setLocalHint] = useState<string | null>(null);
  const [showFreeWordTray, setShowFreeWordTray] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const me = room.players.find((p) => p.id === playerId);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = room.currentTurnPlayerId === playerId;
  const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);

  const connectedPlayers = room.players.filter((p) => p.connected);
  const votesNeeded = Math.floor(Math.max(1, connectedPlayers.length) / 2) + 1;
  const voteCount = room.remixVotePlayerIds.length;
  const hasVoted = room.remixVotePlayerIds.includes(playerId);
  const canRemix = room.words.length >= room.minWordsToRemix;
  const hasPreviousWord = room.words.length > 0;
  const prevWordText = hasPreviousWord ? room.words[room.words.length - 1].word : '';

  const freeWordsRemaining = Math.max(0, room.maxFreeWordsPerTurn - room.freeWordsUsedThisTurn);
  const sentenceCount = room.words.filter((w) => /[.!?]["'”’)\]]*$/.test(w.word)).length;

  const parsedPreview = useMemo(
    () => parseWordSubmission(word, hasPreviousWord, room.freeWordsUsedThisTurn),
    [word, hasPreviousWord, room.freeWordsUsedThisTurn],
  );

  const storyStartsSentence =
    !hasPreviousWord || /[.!?]["'”’)\]]*$/.test(prevWordText);
  const startsSentence =
    storyStartsSentence ||
    /[.!?]["'”’)\]]*$/.test(`${prevWordText}${parsedPreview?.attachToPrevious ?? ''}`);

  useEffect(() => {
    if (isMyTurn) {
      inputRef.current?.focus();
    }
  }, [isMyTurn, room.words.length, storyStartsSentence]);

  const handleWordChange = (val: string) => {
    if (/\s/.test(val)) {
      setLocalHint('Just one word at a time—spaces are blocked!');
      setWord(val.replace(/\s+/g, ''));
      return;
    }
    setLocalHint(null);
    setWord(val.slice(0, 40));
  };

  // Toggle or replace leading close-previous punctuation (. ! ? ,)
  const applyLeadingClose = (mark: string) => {
    if (!isMyTurn || !hasPreviousWord) return;
    setWord((prev) => {
      const match = prev.match(/^([.,!?;:]*)(.*)$/);
      const existingClose = match ? match[1] : '';
      const rest = match ? match[2] : prev;
      if (existingClose === mark) {
        return rest;
      }
      return `${mark}${rest}`.slice(0, 40);
    });
    inputRef.current?.focus();
  };

  // Toggle or replace leading opening punctuation (" ( — ...)
  const applyLeadingOpen = (mark: string) => {
    if (!isMyTurn) return;
    setWord((prev) => {
      const closeMatch = hasPreviousWord ? prev.match(/^([.,!?;:]+)(.*)$/) : null;
      const closePrefix =
        closeMatch && !closeMatch[1].startsWith('..') ? closeMatch[1] : '';
      const afterClose = closePrefix ? prev.slice(closePrefix.length) : prev;

      if (afterClose.startsWith(mark)) {
        return `${closePrefix}${afterClose.slice(mark.length)}`;
      }
      const strippedOpen = afterClose.replace(/^(?:\.\.\.|["'(—])/, '');
      return `${closePrefix}${mark}${strippedOpen}`.slice(0, 40);
    });
    inputRef.current?.focus();
  };

  // Toggle or replace trailing punctuation (. ! ? , ... " ))
  const applyTrailingPunctuation = (mark: string) => {
    if (!isMyTurn) return;
    setWord((prev) => {
      if (!prev.trim()) return prev;
      if (mark === '"' || mark === ')') {
        return prev.endsWith(mark) ? prev.slice(0, -1) : `${prev}${mark}`.slice(0, 40);
      }
      const closingWrapMatch = prev.match(/(["')])$/);
      const closingWrap = closingWrapMatch ? closingWrapMatch[1] : '';
      const withoutWrap = closingWrap ? prev.slice(0, -closingWrap.length) : prev;
      if (withoutWrap.endsWith(mark)) {
        return `${withoutWrap.slice(0, -mark.length)}${closingWrap}`;
      }
      const stripped = withoutWrap.replace(/(?:\.\.\.|[.!?,]+)$/, '');
      if (!stripped) return prev;
      return `${stripped}${mark}${closingWrap}`.slice(0, 40);
    });
    inputRef.current?.focus();
  };

  const applyQuickFreeWord = (freeWord: string) => {
    if (!isMyTurn) return;
    setWord((prev) => {
      // Preserve any leading close-previous or opening punctuation already typed
      const leadingMatch = prev.match(/^([.,!?;:]*(?:\.\.\.|["'(—])?)/);
      const prefix = leadingMatch ? leadingMatch[1] : '';
      return `${prefix}${freeWord}`.slice(0, 40);
    });
    setLocalHint(null);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = word.trim();
    if (!cleaned || /\s/.test(cleaned)) {
      setLocalHint('Enter a single word (no spaces).');
      return;
    }
    if (!parsedPreview || !parsedPreview.wordToken) {
      setLocalHint('Add a word along with your punctuation.');
      return;
    }
    onSubmitWord(cleaned);
    setWord('');
    setLocalHint(null);
  };

  const ringPlayers = room.players.slice(0, 10);

  // Format preview word capitalization if closing previous sentence
  const previewWordDisplay = useMemo(() => {
    if (!parsedPreview) return '';
    const willStartSentence =
      !hasPreviousWord ||
      /[.!?]["'”’)\]]*$/.test(`${prevWordText}${parsedPreview.attachToPrevious}`);
    if (!willStartSentence) return parsedPreview.wordToken;
    return parsedPreview.wordToken.replace(
      /^([^A-Za-z]*)([a-z])/,
      (_m, pre: string, ch: string) => `${pre}${ch.toUpperCase()}`,
    );
  }, [parsedPreview, hasPreviousWord, prevWordText]);

  return (
    <main className="writing-layout">
      <section className="card circle-stage-card" aria-label="Popcorn story stage">
        <div className="circle-header-bar">
          <div className={`turn-callout ${isMyTurn ? 'your-turn' : ''}`}>
            <span style={{ fontSize: '1.25rem' }}>{activePlayer?.avatar ?? '🍿'}</span>
            <span>
              {isMyTurn
                ? room.freeWordsUsedThisTurn > 0
                  ? `Your turn continues! (${room.freeWordsUsedThisTurn}/${room.maxFreeWordsPerTurn} free words used — add your main word)`
                  : 'Your turn! Pop 1 word (or start with 1–2 free words)'
                : room.freeWordsUsedThisTurn > 0
                  ? `${activePlayer?.name ?? 'Player'} is mid-turn (${room.freeWordsUsedThisTurn}/${room.maxFreeWordsPerTurn} free words)...`
                  : `Waiting for ${activePlayer?.name ?? 'next player'}...`}
            </span>
          </div>

          <div className="story-stats">
            <span className="stat-pill">
              {room.words.length} {room.words.length === 1 ? 'word' : 'words'}
            </span>
            <span className="stat-pill">
              {sentenceCount} {sentenceCount === 1 ? 'sentence' : 'sentences'}
            </span>
          </div>
        </div>

        <div className="table-arena">
          {/* Player Circle Visual */}
          <aside className="circle-ring-panel" aria-label="Player turn circle">
            <div className="circle-ring-title">
              <span>The Circle</span>
              <span>↻ Clockwise</span>
            </div>

            <div className="circle-visual-wrap">
              <div className="circle-track" />
              <div className="circle-center-icon">
                <span style={{ fontSize: '1.7rem' }}>🍿</span>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--ink-muted)' }}>
                  ROUND {room.roundNumber}
                </span>
              </div>

              {ringPlayers.map((p, idx) => {
                const angle = (idx / ringPlayers.length) * Math.PI * 2 - Math.PI / 2;
                const radius = ringPlayers.length === 1 ? 0 : 76;
                const x = 105 + Math.cos(angle) * radius;
                const y = 105 + Math.sin(angle) * radius;
                const isActive = p.id === room.currentTurnPlayerId;

                return (
                  <div
                    key={p.id}
                    className={`circle-seat ${isActive ? 'active' : ''} ${
                      !p.connected ? 'disconnected' : ''
                    }`}
                    style={{ left: `${x}px`, top: `${y}px` }}
                    title={`${p.name}${isActive ? ' (Current Turn)' : ''}`}
                  >
                    <div className="circle-seat-avatar" style={{ backgroundColor: p.color }}>
                      {p.avatar}
                    </div>
                    <span className="circle-seat-label">
                      {p.id === playerId ? 'You' : p.name}
                    </span>
                  </div>
                );
              })}
            </div>

            {room.players.length > 10 && (
              <div className="turn-order-list">
                {room.players.map((p) => (
                  <div
                    key={p.id}
                    className={`turn-order-item ${
                      p.id === room.currentTurnPlayerId ? 'active' : ''
                    }`}
                  >
                    <span>{p.avatar}</span>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </span>
                    {p.isHost && <Crown size={13} />}
                  </div>
                ))}
              </div>
            )}
          </aside>

          {/* Live Story Stage */}
          <div className="story-canvas" aria-live="polite">
            {room.words.length === 0 ? (
              <div className="story-empty-state">
                <div style={{ fontSize: '2.5rem' }}>✨</div>
                <h2 style={{ fontSize: '1.45rem', color: 'var(--ink-primary)' }}>
                  The page is blank!
                </h2>
                <p style={{ margin: 0, maxWidth: '42ch', fontWeight: 600 }}>
                  {isMyTurn
                    ? 'Kick off the story! You can drop up to 2 free words (articles, prepositions, or conjunctions like "In", "the") before your main word.'
                    : `${activePlayer?.name ?? 'The first player'} is picking the opening word...`}
                </p>
              </div>
            ) : (
              <div className="story-words-flow">
                {room.words.map((entry) => (
                  <span
                    key={entry.id}
                    className={`story-word-chip ${entry.isFreeWord ? 'is-free-word' : ''}`}
                    style={{ '--word-color': entry.playerColor } as React.CSSProperties}
                    title={`Added by ${entry.playerName}${entry.isFreeWord ? ' (free word)' : ''}`}
                  >
                    {entry.word}
                  </span>
                ))}
                <span className="story-cursor-slot">
                  <span>{activePlayer?.avatar ?? '🍿'}</span>
                  <span>
                    {isMyTurn
                      ? room.freeWordsUsedThisTurn > 0
                        ? 'next word...'
                        : 'your word...'
                      : `${activePlayer?.name}...`}
                  </span>
                </span>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: '0.82rem',
                color: 'var(--ink-muted)',
                fontWeight: 700,
              }}
            >
              <span>
                Tip: Add punctuation before or after your word—leading . ! ? , closes the previous
                word!
              </span>
              {!canRemix && (
                <span>
                  {room.minWordsToRemix - room.words.length} more{' '}
                  {room.minWordsToRemix - room.words.length === 1 ? 'word' : 'words'} to unlock
                  Remix
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Word Entry & Remix Controls Dock */}
      <section
        className={`input-dock ${isMyTurn ? 'active-turn' : ''}`}
        aria-label="Word input and remix controls"
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          {/* Live Turn & Word Classification Bar */}
          {isMyTurn && (
            <div className="word-status-row">
              {parsedPreview ? (
                <span
                  id="word-type-badge"
                  className={`word-status-pill ${
                    parsedPreview.continuesTurn ? 'pill-free' : 'pill-main'
                  }`}
                >
                  {parsedPreview.continuesTurn
                    ? `✨ Free word (${room.freeWordsUsedThisTurn + 1}/${room.maxFreeWordsPerTurn}) — your turn continues!`
                    : parsedPreview.isFreeWord && parsedPreview.endsSentence
                      ? '🎯 Sentence ender — finishes your turn'
                      : parsedPreview.isFreeWord && freeWordsRemaining === 0
                        ? '🎯 Final word (2/2 free words used) — finishes your turn'
                        : '🎯 Main word — finishes your turn'}
                </span>
              ) : (
                <span className="word-status-pill pill-neutral">
                  {freeWordsRemaining > 0
                    ? `✨ Up to ${freeWordsRemaining} free ${
                        freeWordsRemaining === 1 ? 'word' : 'words'
                      } left before your main word`
                    : '🎯 2/2 free words used — next word finishes your turn'}
                </span>
              )}

              {parsedPreview?.attachToPrevious && hasPreviousWord && (
                <span className="smart-punct-preview" id="smart-punct-preview">
                  Preview:{' '}
                  <strong>
                    …{prevWordText}
                    {parsedPreview.attachToPrevious}
                  </strong>{' '}
                  → <strong>{previewWordDisplay}</strong>
                </span>
              )}
            </div>
          )}

          <div className="word-form-row">
            <div className="word-input-wrap">
              <input
                key={storyStartsSentence ? 'sentence-start' : 'mid-sentence'}
                id="word-input"
                ref={inputRef}
                type="text"
                className="text-input"
                placeholder={
                  isMyTurn
                    ? freeWordsRemaining > 0
                      ? 'Type 1 word (e.g. the, was, in, .Suddenly, "flamingo!)'
                      : 'Type your main word to finish your turn...'
                    : `Hang on—${activePlayer?.name ?? 'another player'} is typing...`
                }
                value={word}
                onChange={(e) => handleWordChange(e.target.value)}
                disabled={!isMyTurn}
                autoComplete="off"
                autoCapitalize={startsSentence ? 'sentences' : 'none'}
                spellCheck
              />
            </div>
            <button
              id="btn-submit-word"
              type="submit"
              className={`btn btn-lg ${
                parsedPreview?.continuesTurn ? 'btn-mint' : 'btn-primary'
              }`}
              disabled={!isMyTurn || !parsedPreview?.wordToken}
            >
              <Send size={19} strokeWidth={2.5} />
              {parsedPreview?.continuesTurn ? 'Add Free Word' : 'Pop Word'}
            </button>
          </div>

          {/* Before & After Punctuation Toolbar */}
          <div className="punctuation-toolbar">
            <div className="punct-group">
              <span className="punct-group-label">Before word:</span>
              {LEADING_CLOSE_PUNCTUATION.map((mark) => (
                <button
                  key={`before-close-${mark}`}
                  type="button"
                  className="punct-btn punct-btn-close"
                  disabled={!isMyTurn || !hasPreviousWord}
                  onClick={() => applyLeadingClose(mark)}
                  title={`Attach "${mark}" to end of previous word`}
                  aria-label={`Close previous word with ${mark}`}
                >
                  {mark}
                </button>
              ))}
              <span className="punct-divider" aria-hidden="true" />
              {LEADING_OPEN_PUNCTUATION.map((mark) => (
                <button
                  key={`before-open-${mark}`}
                  type="button"
                  className="punct-btn"
                  disabled={!isMyTurn}
                  onClick={() => applyLeadingOpen(mark)}
                  title={`Open your word with "${mark}"`}
                  aria-label={`Add opening ${mark} before word`}
                >
                  {mark}
                </button>
              ))}
            </div>

            <div className="punct-group">
              <span className="punct-group-label">After word:</span>
              {TRAILING_PUNCTUATION.map((mark) => (
                <button
                  key={`after-${mark}`}
                  type="button"
                  className="punct-btn"
                  disabled={!isMyTurn || word.trim().length === 0}
                  onClick={() => applyTrailingPunctuation(mark)}
                  title={`Add "${mark}" after your word`}
                  aria-label={`Add ${mark} after word`}
                >
                  {mark}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Quick-Pick Free Words Tray */}
          {isMyTurn && freeWordsRemaining > 0 && (
            <div className="free-word-tray">
              <div className="free-word-tray-header">
                <span className="punct-group-label">
                  Quick free words (articles, prepositions, conjunctions, be/do verbs):
                </span>
                <button
                  type="button"
                  className="link-toggle-btn"
                  onClick={() => setShowFreeWordTray((v) => !v)}
                >
                  {showFreeWordTray ? 'Hide' : 'Show'}
                </button>
              </div>
              {showFreeWordTray && (
                <div className="free-word-chips">
                  {QUICK_FREE_WORDS.map((fw) => (
                    <button
                      key={fw}
                      type="button"
                      className="free-word-chip-btn"
                      onClick={() => applyQuickFreeWord(fw)}
                    >
                      {fw}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {(localHint || actionError) && (
            <div style={{ color: '#b5173d', fontWeight: 700, fontSize: '0.86rem' }}>
              {localHint || actionError}
            </div>
          )}
        </form>

        <div className="remix-controls-bar">
          <div className="remix-controls-left">
            <button
              id="btn-vote-remix"
              type="button"
              className={`btn ${hasVoted ? 'btn-mint' : ''}`}
              disabled={!canRemix}
              onClick={onToggleRemixVote}
            >
              <Vote size={18} />
              {hasVoted ? 'Voted to Remix!' : 'Vote to Remix'} ({voteCount}/{votesNeeded})
            </button>

            {isHost && (
              <button
                id="btn-host-remix-now"
                type="button"
                className="btn btn-coral"
                disabled={!canRemix}
                onClick={onTriggerRemix}
              >
                <Sparkles size={18} />
                Remix Now!
              </button>
            )}
          </div>

          {isHost && (
            <div className="remix-controls-right">
              <button
                id="btn-undo-word"
                type="button"
                className="btn btn-sm"
                disabled={room.words.length === 0}
                onClick={onUndoWord}
                title="Remove the last word submitted"
              >
                <RotateCcw size={15} />
                Undo Word
              </button>
              {connectedPlayers.length > 1 && (
                <button
                  id="btn-skip-turn"
                  type="button"
                  className="btn btn-sm"
                  onClick={onSkipTurn}
                  title="Skip current player's turn"
                >
                  <SkipForward size={15} />
                  Skip Turn
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
