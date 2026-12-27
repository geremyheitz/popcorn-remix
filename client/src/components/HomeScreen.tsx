import { useState, type FormEvent } from 'react';
import { ArrowRight, Plus, Users } from 'lucide-react';
import { PLAYER_AVATARS, PLAYER_COLORS } from '../../../shared/genres.js';
import type { GradeLevel, TurnTimerSeconds } from '../../../shared/types.js';
import { WordLimitPicker } from './WordLimitPicker.js';

interface HomeScreenProps {
  initialRoomCode: string;
  initialName: string;
  initialAvatar: string;
  initialColor: string;
  isConnected: boolean;
  error: string | null;
  isSubmitting: boolean;
  onCreateRoom: (
    name: string,
    avatar: string,
    color: string,
    gradeLevel: GradeLevel,
    turnTimerSeconds: TurnTimerSeconds,
    maxTokensPerTurn: number,
  ) => void;
  onJoinRoom: (code: string, name: string, avatar: string, color: string) => void;
}

const TIMER_OPTIONS: { value: TurnTimerSeconds; label: string }[] = [
  { value: 30, label: '30 sec' },
  { value: 60, label: '1 min' },
  { value: 0, label: 'None' },
];

const GRADE_OPTIONS: { value: GradeLevel; label: string; hint: string }[] = [
  { value: 'elementary', label: 'Elementary', hint: '~4th grade reading level' },
  { value: 'teen', label: 'Teen', hint: '~8th grade reading level' },
  { value: 'adult', label: 'Adult', hint: 'Adult reading level' },
];

export function HomeScreen({
  initialRoomCode,
  initialName,
  initialAvatar,
  initialColor,
  isConnected,
  error,
  isSubmitting,
  onCreateRoom,
  onJoinRoom,
}: HomeScreenProps) {
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [name, setName] = useState(initialName);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [avatar, setAvatar] = useState(initialAvatar);
  const [color, setColor] = useState(initialColor);
  const [gradeLevel, setGradeLevel] = useState<GradeLevel>('adult');
  const [turnTimerSeconds, setTurnTimerSeconds] = useState<TurnTimerSeconds>(30);
  const [maxTokensPerTurn, setMaxTokensPerTurn] = useState<number>(3);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim() || 'Popcorn Fan';
    if (mode === 'create') {
      onCreateRoom(trimmedName, avatar, color, gradeLevel, turnTimerSeconds, maxTokensPerTurn);
    } else {
      onJoinRoom(roomCode.trim().toUpperCase(), trimmedName, avatar, color);
    }
  };

  return (
    <main className="home-layout">
      <section className="hero-block" aria-labelledby="hero-heading">
        <div className="hero-logo-row">
          <div className="hero-emblem" aria-hidden="true">
            🍿
          </div>
          <div>
            <h1 id="hero-heading" className="hero-title">
              Popcorn Remix
            </h1>
          </div>
        </div>

        <p className="hero-subtitle">
          Go around the circle adding words to cook up a wildly unpredictable story—then pick or
          spin a genre and watch AI expand your chaos into a full short story with its own{' '}
          <strong>Movie Poster</strong>.
        </p>

        <div className="how-to-play" aria-label="How to play">
          <div className="step-row">
            <span className="step-num step-num-1">1</span>
            <div>
              <strong>Gather Around the Circle</strong>
              <p>Create a room and share the 4-letter code or link—no accounts required.</p>
            </div>
          </div>
          <div className="step-row">
            <span className="step-num step-num-2">2</span>
            <div>
              <strong>Take Turns Adding Words</strong>
              <p>
                Add words in one shot (default up to 3, punctuation counts as a word), hit{' '}
                <em>Pass</em>, or tap <em>Lucky</em> for an AI surprise.
              </p>
            </div>
          </div>
          <div className="step-row">
            <span className="step-num step-num-3">3</span>
            <div>
              <strong>Pick or Spin &amp; See Your Movie Poster</strong>
              <p>
                When the group votes to remix, the leader can spin the Genre Wheel, pick a genre, or
                invent a custom one!
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="card auth-card" aria-label="Create or join a game room">
        <div className="mode-tabs" role="tablist" aria-label="Room mode">
          <button
            id="tab-create-room"
            type="button"
            role="tab"
            aria-selected={mode === 'create'}
            className={`mode-tab ${mode === 'create' ? 'active' : ''}`}
            onClick={() => setMode('create')}
          >
            Host New Room
          </button>
          <button
            id="tab-join-room"
            type="button"
            role="tab"
            aria-selected={mode === 'join'}
            className={`mode-tab ${mode === 'join' ? 'active' : ''}`}
            onClick={() => setMode('join')}
          >
            Join with Code
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-card" style={{ gap: 15 }}>
          <div className="profile-preview">
            <div className="avatar-badge" style={{ backgroundColor: color }}>
              {avatar}
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                {name.trim() || 'Your Nickname'}
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                {mode === 'create' ? 'Room Host' : 'Joining the circle'}
              </div>
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="nickname-input" className="field-label">
              Your Nickname
            </label>
            <input
              id="nickname-input"
              type="text"
              className="text-input"
              placeholder="e.g. Captain Butter"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={20}
              required
              autoComplete="nickname"
            />
          </div>

          {mode === 'join' && (
            <div className="field-group">
              <label htmlFor="room-code-input" className="field-label">
                4-Letter Room Code
              </label>
              <input
                id="room-code-input"
                type="text"
                className="text-input text-input-code"
                placeholder="ABCD"
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                maxLength={6}
                required
                autoComplete="off"
              />
            </div>
          )}

          {mode === 'create' && (
            <>
              <div className="host-settings-grid">
                <div className="field-group">
                  <span className="field-label">Turn Timer</span>
                  <div className="segmented-pills" role="radiogroup" aria-label="Turn timer">
                    {TIMER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        id={`home-timer-${opt.value}`}
                        type="button"
                        role="radio"
                        aria-checked={turnTimerSeconds === opt.value}
                        className={`seg-pill ${turnTimerSeconds === opt.value ? 'active' : ''}`}
                        onClick={() => setTurnTimerSeconds(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field-group">
                  <span className="field-label">Story Grade Level</span>
                  <div className="segmented-pills" role="radiogroup" aria-label="Story grade level">
                    {GRADE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        id={`home-grade-${opt.value}`}
                        type="button"
                        role="radio"
                        aria-checked={gradeLevel === opt.value}
                        title={opt.hint}
                        className={`seg-pill ${gradeLevel === opt.value ? 'active' : ''}`}
                        onClick={() => setGradeLevel(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">Word Limit per Turn</span>
                <WordLimitPicker
                  idPrefix="home"
                  value={maxTokensPerTurn}
                  onChange={setMaxTokensPerTurn}
                />
              </div>
            </>
          )}

          <div className="field-group">
            <span className="field-label">Pick an Avatar</span>
            <div className="avatar-picker-grid">
              {PLAYER_AVATARS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`avatar-opt ${avatar === item ? 'selected' : ''}`}
                  onClick={() => setAvatar(item)}
                  aria-label={`Choose avatar ${item}`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Pick Your Color</span>
            <div className="color-picker-row">
              {PLAYER_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  className={`color-swatch ${color === swatch ? 'selected' : ''}`}
                  style={{ backgroundColor: swatch }}
                  onClick={() => setColor(swatch)}
                  aria-label={`Choose color ${swatch}`}
                />
              ))}
            </div>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}

          {!isConnected && <div className="notice-banner">Connecting to game server...</div>}

          <button
            id={mode === 'create' ? 'btn-create-room' : 'btn-join-room'}
            type="submit"
            className={`btn btn-lg btn-full ${mode === 'create' ? 'btn-primary' : 'btn-mint'}`}
            disabled={!isConnected || isSubmitting || (mode === 'join' && roomCode.trim().length < 3)}
          >
            {mode === 'create' ? (
              <>
                <Plus size={20} strokeWidth={2.75} />
                Create Party Room
              </>
            ) : (
              <>
                <Users size={20} strokeWidth={2.5} />
                Join Room
                <ArrowRight size={19} strokeWidth={2.75} />
              </>
            )}
          </button>
        </form>
      </section>
    </main>
  );
}
