import { useState } from 'react';
import { Check, Copy, Crown, Link2, Lock, Play, Sparkles } from 'lucide-react';
import { PLAYER_AVATARS, PLAYER_COLORS } from '../../../shared/genres.js';
import { formatWordLimitLabel } from '../../../shared/tokens.js';
import type {
  GradeLevel,
  RoomState,
  TurnTimerSeconds,
  UpdateSettingsPayload,
} from '../../../shared/types.js';
import { WordLimitPicker } from './WordLimitPicker.js';

interface LobbyScreenProps {
  room: RoomState;
  playerId: string;
  actionError: string | null;
  onStartGame: () => void;
  onUpdateProfile: (updates: { avatar?: string; color?: string }) => void;
  onUpdateSettings: (updates: UpdateSettingsPayload) => void;
}

const TIMER_OPTIONS: { value: TurnTimerSeconds; label: string }[] = [
  { value: 30, label: '30 sec' },
  { value: 60, label: '1 min' },
  { value: 0, label: 'None' },
];

const GRADE_OPTIONS: { value: GradeLevel; label: string }[] = [
  { value: 'elementary', label: 'Elementary' },
  { value: 'teen', label: 'Teen' },
  { value: 'adult', label: 'Adult' },
];

function formatTimerLabel(seconds: TurnTimerSeconds): string {
  if (seconds === 0) return 'Untimed';
  if (seconds === 60) return '1 min per turn';
  return `${seconds}s per turn`;
}

function formatGradeLabel(grade: GradeLevel): string {
  if (grade === 'elementary') return 'Elementary';
  if (grade === 'teen') return 'Teen';
  return 'Adult';
}

export function LobbyScreen({
  room,
  playerId,
  actionError,
  onStartGame,
  onUpdateProfile,
  onUpdateSettings,
}: LobbyScreenProps) {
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
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const avatarOwners = new Map<string, string>();
  const colorOwners = new Map<string, string>();
  for (const p of room.players) {
    if (p.id !== playerId) {
      avatarOwners.set(p.avatar, p.name);
      colorOwners.set(p.color.toUpperCase(), p.name);
    }
  }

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

        {/* Live Unique Symbol & Color Customizer */}
        {me && (
          <div className="lobby-customize-box" aria-label="Customize your unique symbol and color">
            <div style={{ textAlign: 'left', marginBottom: 10 }}>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.02rem' }}>
                Your Unique Symbol &amp; Color
              </strong>
              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                Every player gets their own symbol and color—locked items are already claimed.
              </p>
            </div>

            <div className="avatar-picker-grid" style={{ marginBottom: 12 }}>
              {PLAYER_AVATARS.map((item) => {
                const owner = avatarOwners.get(item);
                const isSelected = me.avatar === item;
                return (
                  <button
                    key={item}
                    type="button"
                    className={`avatar-opt ${isSelected ? 'selected' : ''} ${
                      owner ? 'taken' : ''
                    }`}
                    disabled={Boolean(owner)}
                    onClick={() => onUpdateProfile({ avatar: item })}
                    title={owner ? `Taken by ${owner}` : `Switch symbol to ${item}`}
                    aria-label={owner ? `${item} taken by ${owner}` : `Choose symbol ${item}`}
                  >
                    <span>{item}</span>
                    {owner && (
                      <span className="taken-lock-dot" aria-hidden="true">
                        <Lock size={10} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="color-picker-row">
              {PLAYER_COLORS.map((swatch) => {
                const owner = colorOwners.get(swatch.toUpperCase());
                const isSelected = me.color.toUpperCase() === swatch.toUpperCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    className={`color-swatch ${isSelected ? 'selected' : ''} ${
                      owner ? 'taken' : ''
                    }`}
                    style={{ backgroundColor: swatch }}
                    disabled={Boolean(owner)}
                    onClick={() => onUpdateProfile({ color: swatch })}
                    title={owner ? `Taken by ${owner}` : `Choose color ${swatch}`}
                    aria-label={owner ? `Color taken by ${owner}` : `Choose color ${swatch}`}
                  >
                    {owner && <Lock size={12} color="#FFFFFF" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>

            {actionError && (
              <div className="error-banner" role="alert" style={{ marginTop: 10, textAlign: 'left' }}>
                {actionError}
              </div>
            )}
          </div>
        )}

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
              {formatWordLimitLabel(room.maxTokensPerTurn)} · {formatTimerLabel(room.turnTimerSeconds)} ·{' '}
              {formatGradeLabel(room.gradeLevel)}
            </p>
          </div>
          <span className="stat-pill">
            {connectedCount} {connectedCount === 1 ? 'player' : 'players'}
          </span>
        </div>

        {/* Game Settings Panel (Editable by Host, visible to everyone) */}
        <div className="lobby-settings-panel" aria-label="Room settings">
          <div className="field-group">
            <span className="field-label">Turn Timer</span>
            {isHost ? (
              <div className="segmented-pills" role="radiogroup" aria-label="Turn timer">
                {TIMER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    id={`lobby-timer-${opt.value}`}
                    type="button"
                    role="radio"
                    aria-checked={room.turnTimerSeconds === opt.value}
                    className={`seg-pill ${room.turnTimerSeconds === opt.value ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ turnTimerSeconds: opt.value })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="stat-pill">{formatTimerLabel(room.turnTimerSeconds)}</span>
            )}
          </div>

          <div className="field-group">
            <span className="field-label">Story Grade Level</span>
            {isHost ? (
              <div className="segmented-pills" role="radiogroup" aria-label="Story grade level">
                {GRADE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    id={`lobby-grade-${opt.value}`}
                    type="button"
                    role="radio"
                    aria-checked={room.gradeLevel === opt.value}
                    title={
                      opt.value === 'elementary'
                        ? '~4th grade reading level'
                        : opt.value === 'teen'
                          ? '~8th grade reading level'
                          : 'Adult reading level'
                    }
                    className={`seg-pill ${room.gradeLevel === opt.value ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ gradeLevel: opt.value })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="stat-pill">{formatGradeLabel(room.gradeLevel)}</span>
            )}
          </div>

          <div className="field-group lobby-word-limit-span">
            <span className="field-label">Word Limit per Turn</span>
            {isHost ? (
              <WordLimitPicker
                idPrefix="lobby"
                value={room.maxTokensPerTurn}
                onChange={(maxTokensPerTurn) => onUpdateSettings({ maxTokensPerTurn })}
              />
            ) : (
              <span className="stat-pill">{formatWordLimitLabel(room.maxTokensPerTurn)}</span>
            )}
          </div>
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
