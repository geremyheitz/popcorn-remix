import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Crown, RotateCcw, Send, SkipForward, Sparkles, Vote } from 'lucide-react';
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

const QUICK_PUNCTUATION = ['.', '!', '?', ',', '...'];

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

  // Approximate sentence count based on sentence-ending punctuation
  const sentenceCount = room.words.filter((w) => /[.!?]["'”’)]*$/.test(w.word)).length;

  useEffect(() => {
    if (isMyTurn) {
      inputRef.current?.focus();
    }
  }, [isMyTurn, room.words.length]);

  const handleWordChange = (val: string) => {
    if (/\s/.test(val)) {
      setLocalHint('Just one word per turn—spaces are blocked!');
      setWord(val.replace(/\s+/g, ''));
      return;
    }
    setLocalHint(null);
    setWord(val.slice(0, 36));
  };

  const appendPunctuation = (mark: string) => {
    if (!isMyTurn) return;
    setWord((prev) => {
      const stripped = prev.replace(/[.!?,]+$/, '');
      if (!stripped) return prev;
      return `${stripped}${mark}`.slice(0, 36);
    });
    inputRef.current?.focus();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = word.trim();
    if (!cleaned || /\s/.test(cleaned)) {
      setLocalHint('Enter a single word (no spaces).');
      return;
    }
    onSubmitWord(cleaned);
    setWord('');
    setLocalHint(null);
  };

  // Compute circle positions for up to 10 visible seats around the ring
  const ringPlayers = room.players.slice(0, 10);

  return (
    <main className="writing-layout">
      <section className="card circle-stage-card" aria-label="Popcorn story stage">
        <div className="circle-header-bar">
          <div className={`turn-callout ${isMyTurn ? 'your-turn' : ''}`}>
            <span style={{ fontSize: '1.25rem' }}>{activePlayer?.avatar ?? '🍿'}</span>
            <span>
              {isMyTurn
                ? 'Your turn! Pop 1 word into the story'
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
                <p style={{ margin: 0, maxWidth: '38ch', fontWeight: 600 }}>
                  {isMyTurn
                    ? 'You have the opening word! Kick off the story with anything—a character, a place, or pure nonsense.'
                    : `${activePlayer?.name ?? 'The first player'} is picking the opening word...`}
                </p>
              </div>
            ) : (
              <div className="story-words-flow">
                {room.words.map((entry) => (
                  <span
                    key={entry.id}
                    className="story-word-chip"
                    style={{ '--word-color': entry.playerColor } as React.CSSProperties}
                    title={`Added by ${entry.playerName}`}
                  >
                    {entry.word}
                  </span>
                ))}
                <span className="story-cursor-slot">
                  <span>{activePlayer?.avatar ?? '🍿'}</span>
                  <span>{isMyTurn ? 'your word...' : `${activePlayer?.name}...`}</span>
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
              <span>Tip: End sentences with . ! or ? so the AI catches every beat.</span>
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
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="word-form-row">
            <div className="word-input-wrap">
              <input
                id="word-input"
                ref={inputRef}
                type="text"
                className="text-input"
                placeholder={
                  isMyTurn
                    ? 'Type 1 word (e.g. Suddenly, dragon, exploded!)'
                    : `Hang on—${activePlayer?.name ?? 'another player'} is typing...`
                }
                value={word}
                onChange={(e) => handleWordChange(e.target.value)}
                disabled={!isMyTurn}
                autoComplete="off"
                spellCheck
              />
            </div>
            <button
              id="btn-submit-word"
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={!isMyTurn || word.trim().length === 0}
            >
              <Send size={19} strokeWidth={2.5} />
              Pop Word
            </button>
          </div>

          <div className="punctuation-bar">
            <div className="punct-buttons">
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                Quick punctuation:
              </span>
              {QUICK_PUNCTUATION.map((mark) => (
                <button
                  key={mark}
                  type="button"
                  className="punct-btn"
                  disabled={!isMyTurn || word.trim().length === 0}
                  onClick={() => appendPunctuation(mark)}
                  aria-label={`Add ${mark} to word`}
                >
                  {mark}
                </button>
              ))}
            </div>

            {(localHint || actionError) && (
              <span style={{ color: '#b5173d', fontWeight: 700, fontSize: '0.86rem' }}>
                {localHint || actionError}
              </span>
            )}
          </div>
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
