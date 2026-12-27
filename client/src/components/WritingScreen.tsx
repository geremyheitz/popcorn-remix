import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Clock,
  Crown,
  Dices,
  FastForward,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Vote,
  Zap,
} from 'lucide-react';
import {
  countOpenDoubleQuotes,
  parseTurnInput,
  storyEndsSentence,
} from '../../../shared/tokens.js';
import type { RoomState } from '../../../shared/types.js';

interface WritingScreenProps {
  room: RoomState;
  playerId: string;
  soundEnabled: boolean;
  actionError: string | null;
  onSubmitWord: (text: string) => void;
  onPassTurn: () => void;
  onFeelingLucky: () => void;
  onToggleRemixVote: () => void;
  onTriggerRemix: () => void;
  onSkipTurn: () => void;
  onUndoWord: () => void;
}

function playTurnChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.065);
      gain.gain.setValueAtTime(0.001, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.065 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.2);
    });
    setTimeout(() => {
      void ctx.close();
    }, 600);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export function WritingScreen({
  room,
  playerId,
  soundEnabled,
  actionError,
  onSubmitWord,
  onPassTurn,
  onFeelingLucky,
  onToggleRemixVote,
  onTriggerRemix,
  onSkipTurn,
  onUndoWord,
}: WritingScreenProps) {
  const [text, setText] = useState('');
  const [localHint, setLocalHint] = useState<string | null>(null);
  const [justBecameMyTurn, setJustBecameMyTurn] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const prevIsMyTurnRef = useRef<boolean>(false);

  const me = room.players.find((p) => p.id === playerId);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = room.currentTurnPlayerId === playerId;
  const isOnDeck = room.onDeckPlayerId === playerId && !isMyTurn;
  const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);

  const connectedPlayers = room.players.filter((p) => p.connected);
  const votesNeeded = Math.floor(Math.max(1, connectedPlayers.length) / 2) + 1;
  const voteCount = room.remixVotePlayerIds.length;
  const hasVoted = room.remixVotePlayerIds.includes(playerId);
  const canRemix = room.words.length >= room.minWordsToRemix;
  const hasPreviousWord = room.words.length > 0;
  const hasOpenDoubleQuote = useMemo(() => countOpenDoubleQuotes(room.words), [room.words]);
  const isTimed = room.turnTimerSeconds > 0 && room.turnDurationMs > 0;
  const isUnlimited = room.maxTokensPerTurn === 0;
  const wordLimitPhrase = isUnlimited
    ? 'as many words as you want'
    : room.maxTokensPerTurn === 1
      ? '1 word'
      : `1–${room.maxTokensPerTurn} words`;
  const maxInputChars = isUnlimited ? 400 : Math.max(80, room.maxTokensPerTurn * 24);

  const sentenceCount = room.words.filter((w) => /[.!?]["'”’)\]]*$/.test(w.word)).length;

  const parsedInput = useMemo(
    () => parseTurnInput(text, hasPreviousWord, hasOpenDoubleQuote, room.maxTokensPerTurn),
    [text, hasPreviousWord, hasOpenDoubleQuote, room.maxTokensPerTurn],
  );

  const storyStartsSentence = useMemo(() => storyEndsSentence(room.words), [room.words]);
  const startsSentence = useMemo(() => {
    if (storyStartsSentence) return true;
    const firstTok = parsedInput.tokens[0];
    return Boolean(firstTok?.kind === 'punctuation' && /[.!?]$/.test(firstTok.text));
  }, [storyStartsSentence, parsedInput]);

  // Smooth 100ms countdown tick when timed
  useEffect(() => {
    if (!isTimed || !room.turnEndsAt || room.isLuckyGenerating) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [isTimed, room.turnEndsAt, room.isLuckyGenerating]);

  const remainingMs =
    isTimed && room.turnEndsAt && !room.isLuckyGenerating
      ? Math.max(0, room.turnEndsAt - nowMs)
      : room.turnDurationMs;
  const remainingSeconds = isTimed ? Math.ceil(remainingMs / 1000) : 0;
  const timerPercent = isTimed
    ? Math.max(0, Math.min(100, (remainingMs / Math.max(1, room.turnDurationMs)) * 100))
    : 100;
  const timerUrgent =
    isTimed && !room.isLuckyGenerating && room.turnEndsAt !== null && remainingSeconds <= 6;

  const timerDisplayText = !isTimed
    ? 'Untimed'
    : room.isLuckyGenerating
      ? 'AI...'
      : `${remainingSeconds}s`;

  // Vibrate phone, play optional chime, and flash spotlight when it becomes YOUR turn
  useEffect(() => {
    const wasMyTurn = prevIsMyTurnRef.current;
    prevIsMyTurnRef.current = isMyTurn;

    if (isMyTurn && !wasMyTurn) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([140, 60, 200]);
        } catch {
          // Ignore unsupported vibration contexts
        }
      }
      if (soundEnabled) {
        playTurnChime();
      }
      setJustBecameMyTurn(true);
      const t = window.setTimeout(() => setJustBecameMyTurn(false), 1800);
      return () => window.clearTimeout(t);
    }
  }, [isMyTurn, soundEnabled]);

  useEffect(() => {
    if (isMyTurn && !room.isLuckyGenerating) {
      inputRef.current?.focus();
    }
  }, [isMyTurn, room.words.length, storyStartsSentence, room.isLuckyGenerating]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!parsedInput.isValid) {
      setLocalHint(parsedInput.error ?? `Enter ${wordLimitPhrase} (or click Pass).`);
      return;
    }
    onSubmitWord(text.trim());
    setText('');
    setLocalHint(null);
  };

  const handlePass = () => {
    setText('');
    setLocalHint(null);
    onPassTurn();
  };

  const ringPlayers = room.players.slice(0, 10);

  return (
    <main className="writing-layout">
      {/* STICKY STATUS + TIMER + ON-DECK HEADER (stays pinned & unmistakable on mobile!) */}
      <div className="sticky-turn-region">
        {isOnDeck ? (
          <div className="on-deck-alert-banner" role="status" aria-live="assertive" id="on-deck-banner">
            <div className="on-deck-icon">
              <Zap size={26} strokeWidth={2.75} />
            </div>
            <div className="on-deck-copy">
              <strong>YOUR TURN IS NEXT!</strong>
              <span>
                You’re up right after <strong>{activePlayer?.name ?? 'current player'}</strong> — get
                your {isUnlimited ? 'next words' : wordLimitPhrase} ready!
              </span>
            </div>
            <div className="on-deck-right">
              <span className="on-deck-pill">UP NEXT</span>
              <div className={`timer-badge timer-badge-compact ${timerUrgent ? 'timer-urgent' : ''}`} id="on-deck-timer-badge">
                <Clock size={16} strokeWidth={2.6} />
                <span>{timerDisplayText}</span>
              </div>
            </div>
          </div>
        ) : isMyTurn ? (
          <div
            className={`your-turn-banner ${justBecameMyTurn ? 'turn-flash' : ''}`}
            role="status"
            aria-live="assertive"
            id="your-turn-banner"
          >
            <div className="your-turn-banner-left">
              <span style={{ fontSize: '1.5rem' }}>{me?.avatar ?? '🍿'}</span>
              <div>
                <strong>IT’S YOUR TURN!</strong>
                <span className="hide-on-xs">
                  Add {wordLimitPhrase} (punctuation counts as 1), Pass, or try Feeling Lucky!
                </span>
              </div>
            </div>

            <div className={`timer-badge ${timerUrgent ? 'timer-urgent' : ''}`} id="turn-timer-badge">
              <Clock size={17} strokeWidth={2.6} />
              <span>{timerDisplayText}</span>
            </div>
          </div>
        ) : (
          <div className="mobile-waiting-sticky" role="status" aria-live="polite" id="mobile-waiting-bar">
            <div className="mobile-waiting-left">
              <span style={{ fontSize: '1.25rem' }}>{activePlayer?.avatar ?? '🍿'}</span>
              <strong>
                {room.isLuckyGenerating
                  ? `🍀 Feeling Lucky for ${activePlayer?.name ?? 'player'}...`
                  : `${activePlayer?.name ?? 'Next player'} is up...`}
              </strong>
            </div>
            <div className={`timer-badge timer-badge-compact ${timerUrgent ? 'timer-urgent' : ''}`} id="waiting-timer-badge">
              <Clock size={15} strokeWidth={2.6} />
              <span>{timerDisplayText}</span>
            </div>
          </div>
        )}

        {/* Sticky thin countdown progress bar right under banner */}
        {isTimed && (
          <div className="turn-timer-track" aria-hidden="true">
            <div
              className={`turn-timer-fill ${timerUrgent ? 'urgent' : ''} ${
                room.isLuckyGenerating ? 'paused' : ''
              }`}
              style={{ width: `${timerPercent}%` }}
            />
          </div>
        )}
      </div>

      {/* COMPACT HORIZONTAL PLAYER STRIP FOR MOBILE (keeps timer, on-deck, story & input above the fold!) */}
      <div className="mobile-circle-strip" aria-label="Player turn order">
        {room.players.map((p) => {
          const isActive = p.id === room.currentTurnPlayerId;
          const seatIsOnDeck = p.id === room.onDeckPlayerId;
          return (
            <div
              key={p.id}
              className={`mobile-seat-pill ${isActive ? 'active' : ''} ${
                seatIsOnDeck ? 'on-deck' : ''
              } ${!p.connected ? 'disconnected' : ''}`}
            >
              <span className="mobile-seat-avatar" style={{ backgroundColor: p.color }}>
                {p.avatar}
              </span>
              <span className="mobile-seat-name">{p.id === playerId ? 'You' : p.name}</span>
              {isActive && <span className="mobile-seat-tag tag-now">NOW</span>}
              {seatIsOnDeck && <span className="mobile-seat-tag tag-next">NEXT</span>}
            </div>
          );
        })}
      </div>

      <section className="card circle-stage-card" aria-label="Popcorn story stage">
        <div className="circle-header-bar">
          <div className={`turn-callout ${isMyTurn ? 'your-turn' : ''}`}>
            <span style={{ fontSize: '1.25rem' }}>{activePlayer?.avatar ?? '🍿'}</span>
            <span>
              {room.isLuckyGenerating
                ? `🍀 Feeling Lucky for ${activePlayer?.name ?? 'player'}...`
                : isMyTurn
                  ? 'Your turn!'
                  : `${activePlayer?.name ?? 'Next player'} is up...`}
            </span>
          </div>

          <div className="story-stats">
            <span className={`stat-pill ${timerUrgent ? 'stat-pill-urgent' : ''}`}>
              ⏱ {timerDisplayText}
            </span>
            <span className="stat-pill">
              {room.words.length} {room.words.length === 1 ? 'word' : 'words'}
            </span>
            <span className="stat-pill">
              {sentenceCount} {sentenceCount === 1 ? 'sentence' : 'sentences'}
            </span>
          </div>
        </div>

        <div className="table-arena">
          {/* Desktop Circular Player Ring */}
          <aside className="circle-ring-panel desktop-only-circle" aria-label="Player turn circle">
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
                const seatIsOnDeck = p.id === room.onDeckPlayerId;

                return (
                  <div
                    key={p.id}
                    className={`circle-seat ${isActive ? 'active' : ''} ${
                      seatIsOnDeck ? 'on-deck' : ''
                    } ${!p.connected ? 'disconnected' : ''}`}
                    style={{ left: `${x}px`, top: `${y}px` }}
                    title={`${p.name}${isActive ? ' (Current Turn)' : seatIsOnDeck ? ' (On Deck)' : ''}`}
                  >
                    {seatIsOnDeck && <span className="seat-on-deck-tag">NEXT</span>}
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
                    {p.id === room.onDeckPlayerId && <span className="mini-next-tag">NEXT</span>}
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
                <p style={{ margin: 0, maxWidth: '44ch', fontWeight: 600 }}>
                  {isMyTurn
                    ? `Kick off the story! Type ${wordLimitPhrase} in the box below (punctuation counts as a word), or hit Feeling Lucky!`
                    : `${activePlayer?.name ?? 'The first player'} is kicking off the story...`}
                </p>
              </div>
            ) : (
              <div className="story-words-flow">
                {room.words.map((entry) => (
                  <span
                    key={entry.id}
                    className={`story-word-chip ${
                      entry.attach === 'prev' ? 'attach-prev' : ''
                    } ${entry.attach === 'next' ? 'attach-next' : ''}`}
                    style={{ '--word-color': entry.playerColor } as React.CSSProperties}
                    title={`Added by ${entry.playerName}${entry.isLucky ? ' · 🍀 I’m Feeling Lucky' : ''}`}
                  >
                    {entry.word}
                  </span>
                ))}
                <span className="story-cursor-slot">
                  <span>{activePlayer?.avatar ?? '🍿'}</span>
                  <span>
                    {room.isLuckyGenerating
                      ? 'feeling lucky...'
                      : isMyTurn
                        ? isUnlimited
                          ? 'your words...'
                          : `${wordLimitPhrase}...`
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
                {isUnlimited
                  ? 'Tip: No word limit! Punctuation (. ! ? , ") counts as a word.'
                  : room.maxTokensPerTurn === 1
                    ? 'Tip: 1 word per turn — punctuation (. ! ? , ") counts as your 1 word.'
                    : `Tip: Punctuation (. ! ? , ") counts as 1 of your ${room.maxTokensPerTurn} words—e.g. ". Charlie was" = 3.`}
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

      {/* Single-Box Word Entry, Pass, Feeling Lucky & Remix Controls Dock */}
      <section
        className={`input-dock ${isMyTurn ? 'active-turn' : ''}`}
        aria-label="Turn entry and remix controls"
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          {isMyTurn && (
            <div className="word-status-row">
              <span
                id="token-count-badge"
                className={`word-status-pill ${
                  parsedInput.count === 0
                    ? 'pill-neutral'
                    : parsedInput.isValid
                      ? 'pill-free'
                      : 'pill-error'
                }`}
              >
                {parsedInput.count === 0
                  ? isUnlimited
                    ? '0 words (unlimited · punctuation counts as 1)'
                    : `0 / ${room.maxTokensPerTurn} ${room.maxTokensPerTurn === 1 ? 'word' : 'words'} (punctuation counts as 1)`
                  : parsedInput.isValid
                    ? isUnlimited
                      ? `${parsedInput.count} ${parsedInput.count === 1 ? 'word' : 'words'} ready (unlimited)`
                      : `${parsedInput.count} / ${room.maxTokensPerTurn} ${
                          parsedInput.count === 1 ? 'word' : 'words'
                        } ready`
                    : parsedInput.error}
              </span>

              {parsedInput.count > 0 && (
                <span className="smart-punct-preview" id="token-preview">
                  Tokens: <strong>{parsedInput.tokens.map((t) => t.text).join(' · ')}</strong>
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
                  room.isLuckyGenerating
                    ? '🍀 Asking Gemini for a lucky turn...'
                    : isMyTurn
                      ? isUnlimited
                        ? 'Type as many words as you like (punctuation counts as 1)...'
                        : room.maxTokensPerTurn === 1
                          ? 'Type 1 word or punctuation mark (e.g. flamingo, !, .)'
                          : `Type ${wordLimitPhrase} (e.g. . Charlie was, the sleepy flamingo, tacos!)`
                      : `Hang on—${activePlayer?.name ?? 'another player'} is typing...`
                }
                value={text}
                onChange={(e) => {
                  setLocalHint(null);
                  setText(e.target.value.slice(0, maxInputChars));
                }}
                disabled={!isMyTurn || room.isLuckyGenerating}
                autoComplete="off"
                autoCapitalize={startsSentence ? 'sentences' : 'none'}
                spellCheck
              />
            </div>

            <div className="turn-action-buttons">
              <button
                id="btn-submit-word"
                type="submit"
                className="btn btn-primary btn-lg"
                disabled={!isMyTurn || room.isLuckyGenerating || !parsedInput.isValid}
              >
                <Send size={18} strokeWidth={2.5} />
                Pop Turn
              </button>

              {isMyTurn && (
                <>
                  <button
                    id="btn-pass-turn"
                    type="button"
                    className="btn btn-lg"
                    disabled={room.isLuckyGenerating}
                    onClick={handlePass}
                    title="Pass your turn without adding any words (0 words)"
                  >
                    <FastForward size={18} strokeWidth={2.5} />
                    Pass
                  </button>

                  <button
                    id="btn-feeling-lucky"
                    type="button"
                    className="btn btn-sky btn-lg"
                    disabled={room.isLuckyGenerating}
                    onClick={onFeelingLucky}
                    title={
                      isUnlimited
                        ? 'Let AI add a few surprise words (and optional punctuation) for you!'
                        : room.maxTokensPerTurn === 1
                          ? 'Let AI add 1 surprise word for you!'
                          : `Let AI add ${wordLimitPhrase} (and optional punctuation) for you!`
                    }
                  >
                    <Dices size={18} strokeWidth={2.5} />
                    {room.isLuckyGenerating ? 'Rolling...' : 'Lucky'}
                  </button>
                </>
              )}
            </div>
          </div>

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
                disabled={room.words.length === 0 || room.isLuckyGenerating}
                onClick={onUndoWord}
                title="Undo the last turn submitted"
              >
                <RotateCcw size={15} />
                Undo Turn
              </button>
              {connectedPlayers.length > 1 && (
                <button
                  id="btn-skip-turn"
                  type="button"
                  className="btn btn-sm"
                  disabled={room.isLuckyGenerating}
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
