import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Dices,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Vote,
  Zap,
} from 'lucide-react';
import {
  QUICK_FREE_WORDS,
  countOpenDoubleQuotes,
  evaluateTurnInput,
  storyEndsSentence,
} from '../../../shared/freeWords.js';
import type { RoomState } from '../../../shared/types.js';

interface WritingScreenProps {
  room: RoomState;
  playerId: string;
  soundEnabled: boolean;
  actionError: string | null;
  onSubmitWord: (word: string) => void;
  onEndTurn: () => void;
  onFeelingLucky: () => void;
  onToggleRemixVote: () => void;
  onTriggerRemix: () => void;
  onSkipTurn: () => void;
  onUndoWord: () => void;
}

function playTurnChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // Cheerful C5-E5-G5 pop arpeggio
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
  onEndTurn,
  onFeelingLucky,
  onToggleRemixVote,
  onTriggerRemix,
  onSkipTurn,
  onUndoWord,
}: WritingScreenProps) {
  const [word, setWord] = useState('');
  const [localHint, setLocalHint] = useState<string | null>(null);
  const [showFreeWordTray, setShowFreeWordTray] = useState(true);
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

  const freeWordsRemaining = Math.max(0, room.maxFreeWordsPerTurn - room.freeWordsUsedThisTurn);
  const sentenceCount = room.words.filter((w) => /[.!?]["'”’)\]]*$/.test(w.word)).length;

  const evaluatedInput = useMemo(
    () =>
      evaluateTurnInput(word, hasPreviousWord, hasOpenDoubleQuote, {
        mainWordUsed: room.mainWordUsedThisTurn,
        freeWordsUsed: room.freeWordsUsedThisTurn,
      }),
    [word, hasPreviousWord, hasOpenDoubleQuote, room.mainWordUsedThisTurn, room.freeWordsUsedThisTurn],
  );

  const storyStartsSentence = useMemo(() => storyEndsSentence(room.words), [room.words]);
  const startsSentence = useMemo(() => {
    if (storyStartsSentence) return true;
    const firstTok = evaluatedInput?.tokens[0];
    return Boolean(firstTok?.kind === 'punctuation' && /[.!?]$/.test(firstTok.text));
  }, [storyStartsSentence, evaluatedInput]);

  // Smooth 100ms countdown tick for the 20s turn timer
  useEffect(() => {
    if (!room.turnEndsAt || room.isLuckyGenerating) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [room.turnEndsAt, room.isLuckyGenerating]);

  const remainingMs =
    room.turnEndsAt && !room.isLuckyGenerating ? Math.max(0, room.turnEndsAt - nowMs) : room.turnDurationMs;
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const timerPercent = Math.max(0, Math.min(100, (remainingMs / Math.max(1, room.turnDurationMs)) * 100));
  const timerUrgent = !room.isLuckyGenerating && room.turnEndsAt !== null && remainingSeconds <= 5;

  // Vibrate phone, play optional chime, and flash spotlight when it becomes YOUR turn!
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

  const handleWordChange = (val: string) => {
    if (/\s/.test(val)) {
      setLocalHint('One word or punctuation at a time—spaces are blocked!');
      setWord(val.replace(/\s+/g, ''));
      return;
    }
    setLocalHint(null);
    setWord(val.slice(0, 40));
  };

  const applyQuickFreeWord = (freeWord: string) => {
    if (!isMyTurn || room.isLuckyGenerating) return;
    setWord(freeWord);
    setLocalHint(null);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = word.trim();
    if (!cleaned || /\s/.test(cleaned)) {
      setLocalHint('Enter a single word or punctuation mark (no spaces).');
      return;
    }
    if (!evaluatedInput) {
      setLocalHint('Enter a valid word or punctuation mark.');
      return;
    }
    if (!evaluatedInput.validForBudget) {
      setLocalHint(evaluatedInput.error ?? 'Exceeds remaining words for this turn.');
      return;
    }
    onSubmitWord(cleaned);
    setWord('');
    setLocalHint(null);
  };

  const ringPlayers = room.players.slice(0, 10);

  return (
    <main className="writing-layout">
      {/* BIG & OBVIOUS ON-DECK ALERT BANNER */}
      {isOnDeck && (
        <div className="on-deck-alert-banner" role="status" aria-live="assertive" id="on-deck-banner">
          <div className="on-deck-icon">
            <Zap size={28} strokeWidth={2.75} />
          </div>
          <div className="on-deck-copy">
            <strong>YOU ARE ON DECK — GET READY!</strong>
            <span>
              You go right after <strong>{activePlayer?.name ?? 'the current player'}</strong>!
              Start thinking of your word now!
            </span>
          </div>
          <span className="on-deck-pill">UP NEXT</span>
        </div>
      )}

      {/* BIG YOUR-TURN ALERT BANNER */}
      {isMyTurn && (
        <div
          className={`your-turn-banner ${justBecameMyTurn ? 'turn-flash' : ''}`}
          role="status"
          aria-live="assertive"
          id="your-turn-banner"
        >
          <div className="your-turn-banner-left">
            <span style={{ fontSize: '1.6rem' }}>{me?.avatar ?? '🍿'}</span>
            <div>
              <strong>IT’S YOUR TURN!</strong>
              <span>
                {room.mainWordUsedThisTurn
                  ? freeWordsRemaining > 0
                    ? `Main word added! Add up to ${freeWordsRemaining} more free ${
                        freeWordsRemaining === 1 ? 'word' : 'words'
                      }/punctuation or click End Turn.`
                    : 'Turn complete!'
                  : `Add 1 main word + up to ${freeWordsRemaining} free ${
                      freeWordsRemaining === 1 ? 'word' : 'words'
                    }/punctuation (in any order).`}
              </span>
            </div>
          </div>

          <div className={`timer-badge ${timerUrgent ? 'timer-urgent' : ''}`} id="turn-timer-badge">
            <Clock size={18} strokeWidth={2.6} />
            <span>{room.isLuckyGenerating ? 'AI...' : `${remainingSeconds}s`}</span>
          </div>
        </div>
      )}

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
            {!isMyTurn && (
              <span className={`stat-pill ${timerUrgent ? 'stat-pill-urgent' : ''}`}>
                ⏱ {room.isLuckyGenerating ? 'AI...' : `${remainingSeconds}s`}
              </span>
            )}
            <span className="stat-pill">
              {room.words.length} {room.words.length === 1 ? 'entry' : 'entries'}
            </span>
            <span className="stat-pill">
              {sentenceCount} {sentenceCount === 1 ? 'sentence' : 'sentences'}
            </span>
          </div>
        </div>

        {/* 20-second visual countdown bar */}
        <div className="turn-timer-track" aria-hidden="true">
          <div
            className={`turn-timer-fill ${timerUrgent ? 'urgent' : ''} ${
              room.isLuckyGenerating ? 'paused' : ''
            }`}
            style={{ width: `${timerPercent}%` }}
          />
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
                    ? 'Kick off the story! Each turn lets you add 1 main word plus up to 2 free words or punctuation (before or after), or hit I’m Feeling Lucky!'
                    : `${activePlayer?.name ?? 'The first player'} is kicking off the story...`}
                </p>
              </div>
            ) : (
              <div className="story-words-flow">
                {room.words.map((entry) => (
                  <span
                    key={entry.id}
                    className={`story-word-chip ${
                      entry.kind !== 'main' ? 'is-free-word' : ''
                    } ${entry.attach === 'prev' ? 'attach-prev' : ''} ${
                      entry.attach === 'next' ? 'attach-next' : ''
                    }`}
                    style={{ '--word-color': entry.playerColor } as React.CSSProperties}
                    title={`Added by ${entry.playerName}${
                      entry.kind === 'punctuation'
                        ? ' (punctuation · free)'
                        : entry.kind === 'free'
                          ? ' (free word)'
                          : ''
                    }${entry.isLucky ? ' · 🍀 I’m Feeling Lucky' : ''}`}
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
                        ? room.mainWordUsedThisTurn
                          ? 'free word or End Turn...'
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
                Free words = articles, prepositions, conjunctions, pronouns, be/do verbs, &amp;
                punctuation (. ! ? , &quot;).
              </span>
              {!canRemix && (
                <span>
                  {room.minWordsToRemix - room.words.length} more{' '}
                  {room.minWordsToRemix - room.words.length === 1 ? 'entry' : 'entries'} to unlock
                  Remix
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Word Entry, End Turn, Feeling Lucky & Remix Controls Dock */}
      <section
        className={`input-dock ${isMyTurn ? 'active-turn' : ''}`}
        aria-label="Word input and remix controls"
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          {/* Turn Budget & Live Preview Row */}
          {isMyTurn && (
            <div className="word-status-row">
              <div className="budget-pills-group">
                <span
                  className={`word-status-pill ${
                    room.mainWordUsedThisTurn ? 'pill-done' : 'pill-main'
                  }`}
                >
                  {room.mainWordUsedThisTurn ? '✅ Main word: 1/1' : '🎯 Main word: 0/1'}
                </span>
                <span
                  className={`word-status-pill ${
                    freeWordsRemaining > 0 ? 'pill-free' : 'pill-neutral'
                  }`}
                >
                  ✨ Free / punct: {room.freeWordsUsedThisTurn}/{room.maxFreeWordsPerTurn}
                </span>
              </div>

              {evaluatedInput && (
                <span
                  id="word-type-badge"
                  className={`word-status-pill ${
                    !evaluatedInput.validForBudget
                      ? 'pill-error'
                      : evaluatedInput.wouldAutoEndTurn
                        ? 'pill-main'
                        : evaluatedInput.mainCount > 0
                          ? 'pill-main'
                          : 'pill-free'
                  }`}
                >
                  {!evaluatedInput.validForBudget
                    ? evaluatedInput.error
                    : evaluatedInput.tokens.length > 1
                      ? `Splits into ${evaluatedInput.tokens.map((t) => `"${t.text}"`).join(' + ')}${
                          evaluatedInput.wouldAutoEndTurn ? ' · ends turn' : ''
                        }`
                      : evaluatedInput.tokens[0].kind === 'punctuation'
                        ? `Punctuation (free word)${evaluatedInput.wouldAutoEndTurn ? ' · ends turn' : ''}`
                        : evaluatedInput.tokens[0].kind === 'free'
                          ? `Free word${evaluatedInput.wouldAutoEndTurn ? ' · ends turn' : ''}`
                          : `Main word${evaluatedInput.wouldAutoEndTurn ? ' · ends turn' : ' · can still add free words or End Turn'}`}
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
                      ? room.mainWordUsedThisTurn
                        ? 'Add a free word / punctuation (e.g. ., was, the) or click End Turn'
                        : 'Type 1 word or punctuation (e.g. ., Charlie, was, he)'
                      : `Hang on—${activePlayer?.name ?? 'another player'} is typing...`
                }
                value={word}
                onChange={(e) => handleWordChange(e.target.value)}
                disabled={!isMyTurn || room.isLuckyGenerating}
                autoComplete="off"
                autoCapitalize={startsSentence ? 'sentences' : 'none'}
                spellCheck
              />
            </div>

            <button
              id="btn-submit-word"
              type="submit"
              className={`btn btn-lg ${
                evaluatedInput?.validForBudget && evaluatedInput.mainCount === 0
                  ? 'btn-mint'
                  : 'btn-primary'
              }`}
              disabled={
                !isMyTurn ||
                room.isLuckyGenerating ||
                !evaluatedInput ||
                !evaluatedInput.validForBudget
              }
            >
              <Send size={18} strokeWidth={2.5} />
              {evaluatedInput?.validForBudget && evaluatedInput.mainCount === 0
                ? 'Add Free'
                : 'Add Word'}
            </button>

            {isMyTurn && (
              <>
                <button
                  id="btn-end-turn"
                  type="button"
                  className="btn btn-mint btn-lg"
                  disabled={!room.mainWordUsedThisTurn || room.isLuckyGenerating}
                  onClick={onEndTurn}
                  title={
                    room.mainWordUsedThisTurn
                      ? 'Finish your turn and pass to the next player'
                      : 'Add your main word first to end your turn'
                  }
                >
                  <CheckCircle2 size={18} strokeWidth={2.5} />
                  End Turn
                </button>

                <button
                  id="btn-feeling-lucky"
                  type="button"
                  className="btn btn-sky btn-lg"
                  disabled={room.isLuckyGenerating}
                  onClick={onFeelingLucky}
                  title="Let AI add a main word (+ optional free words/punctuation) and finish your turn!"
                >
                  <Dices size={18} strokeWidth={2.5} />
                  {room.isLuckyGenerating ? 'Rolling...' : 'Feeling Lucky'}
                </button>
              </>
            )}
          </div>

          {/* Optional Quick-Pick Free Words Tray */}
          {isMyTurn && freeWordsRemaining > 0 && !room.isLuckyGenerating && (
            <div className="free-word-tray">
              <div className="free-word-tray-header">
                <span className="punct-group-label">
                  Quick free words (articles, prepositions, conjunctions, pronouns, be/do verbs —
                  plus type . ! ? , &quot; directly):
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
                disabled={room.words.length === 0 || room.isLuckyGenerating}
                onClick={onUndoWord}
                title="Remove the last entry submitted"
              >
                <RotateCcw size={15} />
                Undo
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
