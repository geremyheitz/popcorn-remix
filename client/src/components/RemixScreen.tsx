import { useState } from 'react';
import { Check, Copy, Dices, Download, Film, PlusCircle, Sparkles } from 'lucide-react';
import { REACTION_EMOJIS } from '../../../shared/genres.js';
import type { GradeLevel, RemixStory, RoomState } from '../../../shared/types.js';

interface RemixScreenProps {
  room: RoomState;
  playerId: string;
  remix: RemixStory;
  onReRemix: () => void;
  onNewRound: () => void;
  onSendReaction: (emoji: string) => void;
}

function gradeBadgeLabel(gradeLevel: GradeLevel): string {
  if (gradeLevel === 'elementary') return 'Elementary';
  if (gradeLevel === 'teen') return 'Teen';
  return 'Adult';
}

export function RemixScreen({
  room,
  playerId,
  remix,
  onReRemix,
  onNewRound,
  onSendReaction,
}: RemixScreenProps) {
  const [copied, setCopied] = useState(false);

  const me = room.players.find((p) => p.id === playerId);
  const isHost = Boolean(me?.isHost);

  const paragraphs = remix.body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const handleCopyStory = async () => {
    const text = [
      `${remix.genre.emoji} ${remix.title} (${remix.genre.name} · ${gradeBadgeLabel(remix.gradeLevel)})`,
      '',
      remix.body,
      '',
      `— Remixed from our popcorn story: "${remix.promptText}"`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  const handleDownloadPoster = () => {
    if (!remix.posterUrl) return;
    const ext = remix.posterUrl.startsWith('data:image/svg+xml') ? 'svg' : 'png';
    const slug = (remix.title || 'popcorn-remix')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const link = document.createElement('a');
    link.href = remix.posterUrl;
    link.download = `${slug || 'popcorn-remix'}-poster.${ext}`;
    link.click();
  };

  return (
    <main className="reveal-layout">
      <article className="card storybook-card" aria-live="polite">
        <header
          className="storybook-banner"
          style={{
            backgroundColor: remix.genre.color,
            color: remix.genre.textColor,
          }}
        >
          <div className="genre-pill-large">
            <span style={{ fontSize: '1.5rem' }}>{remix.genre.emoji}</span>
            <div>
              <div>{remix.genre.name} Remix</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, opacity: 0.9 }}>
                {remix.genre.tagline} · {gradeBadgeLabel(remix.gradeLevel)}
              </div>
            </div>
          </div>

          {remix.isStreaming ? (
            <span className="streaming-badge">
              <Sparkles size={15} />
              Writing live...
            </span>
          ) : (
            <span className="streaming-badge">Round {remix.roundNumber} Complete</span>
          )}
        </header>

        <div className="storybook-body">
          <h1 className="story-title">
            {remix.title || `Crafting your ${remix.genre.name.toLowerCase()}...`}
          </h1>

          <div className="story-prose">
            {paragraphs.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', fontStyle: 'italic' }}>
                Popping kernels and spinning the plot
                <span className="typing-caret" aria-hidden="true" />
              </p>
            ) : (
              paragraphs.map((para, idx) => (
                <p key={idx}>
                  {para}
                  {remix.isStreaming && idx === paragraphs.length - 1 && (
                    <span className="typing-caret" aria-hidden="true" />
                  )}
                </p>
              ))
            )}
          </div>
        </div>

        <footer className="storybook-footer">
          <div className="reaction-bar">
            <span style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--ink-secondary)' }}>
              React live:
            </span>
            <div className="reaction-buttons">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="reaction-btn"
                  onClick={() => onSendReaction(emoji)}
                  aria-label={`Send ${emoji} reaction`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div className="reveal-actions-row">
            {isHost ? (
              <>
                <button
                  id="btn-re-remix"
                  type="button"
                  className="btn btn-coral"
                  disabled={remix.isStreaming}
                  onClick={onReRemix}
                >
                  <Dices size={19} />
                  Re-Remix in Another Genre
                </button>
                <button
                  id="btn-new-round"
                  type="button"
                  className="btn btn-primary"
                  disabled={remix.isStreaming}
                  onClick={onNewRound}
                >
                  <PlusCircle size={19} />
                  New Popcorn Story
                </button>
              </>
            ) : (
              <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                {remix.isStreaming
                  ? 'Enjoy the live reveal!'
                  : 'Waiting for host to re-remix or start a new round...'}
              </span>
            )}

            <button
              id="btn-copy-story"
              type="button"
              className="btn"
              style={{ marginLeft: 'auto' }}
              disabled={remix.isStreaming}
              onClick={handleCopyStory}
            >
              {copied ? <Check size={17} /> : <Copy size={17} />}
              {copied ? 'Copied Story!' : 'Copy Story'}
            </button>
          </div>
        </footer>
      </article>

      <aside className="prompt-sidebar" aria-label="Movie poster and original popcorn prompt">
        {/* Theatrical 2:3 Movie Poster Card */}
        <section className="card poster-card" aria-label="Story movie poster">
          <div className="poster-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Film size={18} />
              <h2 style={{ fontSize: '1.15rem' }}>Movie Poster</h2>
            </div>
            {remix.posterStatus === 'ready' && remix.posterUrl && (
              <button
                id="btn-download-poster"
                type="button"
                className="btn btn-sm"
                onClick={handleDownloadPoster}
              >
                <Download size={14} />
                Save
              </button>
            )}
          </div>

          {remix.posterStatus === 'ready' && remix.posterUrl ? (
            <div className="poster-frame">
              <img
                src={remix.posterUrl}
                alt={`Movie poster for ${remix.title}`}
                className="poster-image"
              />
            </div>
          ) : remix.posterStatus === 'error' ? (
            <div className="poster-placeholder">
              <span style={{ fontSize: '2rem' }}>🎬</span>
              <strong>Poster unavailable</strong>
              <span>Could not generate poster for this round.</span>
            </div>
          ) : (
            <div className="poster-placeholder poster-loading">
              <span style={{ fontSize: '2.2rem' }}>🎬</span>
              <strong>{remix.isStreaming ? 'Poster up next...' : 'Designing your Movie Poster...'}</strong>
              <span>Illustrating {remix.genre.name} cover art</span>
            </div>
          )}

          {remix.posterNote && (
            <p className="poster-note">{remix.posterNote}</p>
          )}
        </section>

        <section className="card card-warm">
          <h2 style={{ fontSize: '1.25rem', marginBottom: 6 }}>Original Popcorn Prompt</h2>
          <p
            style={{
              margin: '0 0 14px',
              fontSize: '0.84rem',
              fontWeight: 600,
              color: 'var(--ink-secondary)',
            }}
          >
            Built around the circle ({remix.words.length} words):
          </p>

          <div className="prompt-words-compact">
            {remix.words.map((entry) => (
              <span
                key={entry.id}
                className={`prompt-word-tag ${entry.attach === 'prev' ? 'attach-prev' : ''} ${
                  entry.attach === 'next' ? 'attach-next' : ''
                }`}
                style={{ '--word-color': entry.playerColor } as React.CSSProperties}
                title={`Added by ${entry.playerName}${entry.isLucky ? ' (🍀 Lucky)' : ''}`}
              >
                {entry.word}
              </span>
            ))}
          </div>
        </section>

        {remix.isDemoMode && (
          <div className="demo-callout">
            <strong>Demo Storyteller Mode:</strong> Connect a Google Gemini API key to generate
            bespoke AI stories.
          </div>
        )}

        {remix.error && (
          <div className="error-banner" role="status">
            {remix.error}
          </div>
        )}
      </aside>
    </main>
  );
}
