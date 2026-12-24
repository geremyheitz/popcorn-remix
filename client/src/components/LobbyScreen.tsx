import { useState } from 'react';
import { Check, Copy, Crown, Link2, Play, Sparkles } from 'lucide-react';
import type { RoomState } from '../../../shared/types.js';

interface LobbyScreenProps {
  room: RoomState;
  playerId: string;
  onStartGame: () => void;
}

export function LobbyScreen({ room, playerId, onStartGame }: LobbyScreenProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const me = room.players.find((p) => p.id === playerId);
  const isHost = Boolean(me?.isHost);
  const connectedCount = room.players.filter((p) => p.connected).length;

  const inviteUrl = `${window.location.origin}/?room=${room.code}`;

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts; fallback silently.
    }
  };

  return (
    <main className="lobby-grid">
      <section className="card invite-card" aria-labelledby="invite-heading">
        <div>
          <h1 id="invite-heading" style={{ fontSize: '1.7rem', marginBottom: 6 }}>
            Invite Your Circle
          </h1>
          <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '0.94rem', fontWeight: 600 }}>
            Send this code or invite link so friends can jump right in.
          </p>
        </div>

        <div className="big-room-code" aria-label={`Room code ${room.code}`}>
          {room.code}
        </div>

        <div className="invite-actions">
          <button
            id="btn-copy-code"
            type="button"
            className="btn"
            onClick={() => copyText(room.code, 'code')}
          >
            {copiedType === 'code' ? <Check size={18} /> : <Copy size={18} />}
            {copiedType === 'code' ? 'Copied!' : 'Copy Code'}
          </button>
          <button
            id="btn-copy-link"
            type="button"
            className="btn btn-sky"
            onClick={() => copyText(inviteUrl, 'link')}
          >
            {copiedType === 'link' ? <Check size={18} /> : <Link2 size={18} />}
            {copiedType === 'link' ? 'Link Copied!' : 'Copy Invite Link'}
          </button>
        </div>

        {!room.geminiConfigured && (
          <div className="demo-callout" style={{ textAlign: 'left' }}>
            <strong>Demo Storyteller active:</strong> Connect a Google Gemini API key to switch on
            live AI remixes.
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="players-heading">
        <div className="roster-header">
          <div>
            <h2 id="players-heading" style={{ fontSize: '1.65rem' }}>
              Players in the Circle
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)', fontSize: '0.9rem', fontWeight: 600 }}>
              Turns go clockwise in the order players join.
            </p>
          </div>
          <span className="stat-pill">
            {connectedCount} {connectedCount === 1 ? 'player' : 'players'}
          </span>
        </div>

        <div className="player-grid">
          {room.players.map((p, idx) => (
            <div
              key={p.id}
              className={`player-tile ${p.id === playerId ? 'is-you' : ''} ${
                !p.connected ? 'disconnected' : ''
              }`}
            >
              <div className="avatar-badge" style={{ backgroundColor: p.color }}>
                {p.avatar}
              </div>
              <div className="player-meta">
                <div className="player-name">
                  <span>{p.name}</span>
                  {p.isHost && (
                    <Crown
                      size={15}
                      color="#C98A00"
                      fill="#FFD23F"
                      aria-label="Host"
                      style={{ flexShrink: 0 }}
                    />
                  )}
                </div>
                <div className="player-sub">
                  Seat #{idx + 1}
                  {p.id === playerId ? ' · You' : ''}
                  {!p.connected ? ' · Reconnecting...' : ''}
                </div>
              </div>
            </div>
          ))}
        </div>

        {connectedCount === 1 && (
          <div className="notice-banner" style={{ marginBottom: 16 }}>
            <Sparkles size={18} style={{ flexShrink: 0 }} />
            <span>
              Best with 2+ players! Open the invite link in another browser tab to test multiplayer,
              or start solo right now.
            </span>
          </div>
        )}

        {isHost ? (
          <button
            id="btn-start-story"
            type="button"
            className="btn btn-primary btn-lg btn-full"
            onClick={onStartGame}
          >
            <Play size={20} fill="currentColor" />
            Start Popcorn Story!
          </button>
        ) : (
          <div className="notice-banner" style={{ justifyContent: 'center', padding: '14px' }}>
            Waiting for the host to kick off the popcorn story...
          </div>
        )}
      </section>
    </main>
  );
}
