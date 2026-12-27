import { useState, type FormEvent } from 'react';
import { Crown, Dices, Sparkles, Wand2 } from 'lucide-react';
import { GENRES } from '../../../shared/genres.js';
import { formatTokenList } from '../../../shared/tokens.js';
import type { ChooseGenrePayload, GradeLevel, RoomState } from '../../../shared/types.js';

interface ChooseGenreScreenProps {
  room: RoomState;
  playerId: string;
  actionError: string | null;
  onChooseGenre: (payload: ChooseGenrePayload) => void;
  onUpdateGradeLevel: (gradeLevel: GradeLevel) => void;
}

const GRADE_OPTIONS: { value: GradeLevel; label: string; hint: string }[] = [
  { value: 'elementary', label: 'Elementary', hint: '~4th grade reading level' },
  { value: 'teen', label: 'Teen', hint: '~8th grade reading level' },
  { value: 'adult', label: 'Adult', hint: 'Adult reading level' },
];

export function ChooseGenreScreen({
  room,
  playerId,
  actionError,
  onChooseGenre,
  onUpdateGradeLevel,
}: ChooseGenreScreenProps) {
  const [customGenre, setCustomGenre] = useState('');

  const me = room.players.find((p) => p.id === playerId);
  const host = room.players.find((p) => p.isHost);
  const isHost = Boolean(me?.isHost);
  const storyText = formatTokenList(room.words);

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customGenre.trim();
    if (cleaned.length < 2) return;
    onChooseGenre({ mode: 'custom', customGenre: cleaned, gradeLevel: room.gradeLevel });
  };

  return (
    <main className="choose-genre-layout">
      <section className="card card-warm" aria-label="Completed popcorn story">
        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--ink-secondary)', marginBottom: 6 }}>
          YOUR POPCORN STORY ({room.words.length} WORDS)
        </div>
        <p className="choose-genre-story-quote">“{storyText}”</p>
      </section>

      {isHost ? (
        <section className="card choose-genre-card" aria-labelledby="choose-genre-heading">
          <div className="choose-genre-head">
            <div>
              <h1 id="choose-genre-heading" style={{ fontSize: 'clamp(1.65rem, 3.6vw, 2.2rem)' }}>
                Leader’s Call: Spin or Pick a Genre!
              </h1>
              <p style={{ margin: '6px 0 0', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                Let fate spin the wheel, pick one of the 12 genres below, or invent your own.
              </p>
            </div>
            <button
              id="btn-choose-spin-wheel"
              type="button"
              className="btn btn-coral btn-lg"
              onClick={() => onChooseGenre({ mode: 'spin', gradeLevel: room.gradeLevel })}
            >
              <Dices size={22} />
              Spin the Wheel!
            </button>
          </div>

          <div className="choose-grade-bar">
            <span className="field-label">Story Grade Level:</span>
            <div className="segmented-pills" role="radiogroup" aria-label="Story grade level">
              {GRADE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  id={`choose-grade-${opt.value}`}
                  type="button"
                  role="radio"
                  aria-checked={room.gradeLevel === opt.value}
                  title={opt.hint}
                  className={`seg-pill ${room.gradeLevel === opt.value ? 'active' : ''}`}
                  onClick={() => onUpdateGradeLevel(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {actionError && (
            <div className="error-banner" role="alert">
              {actionError}
            </div>
          )}

          <div className="genre-picker-grid" role="list" aria-label="Built-in story genres">
            {GENRES.map((genre) => (
              <button
                key={genre.id}
                id={`btn-genre-${genre.id}`}
                type="button"
                className="genre-choice-tile"
                style={{
                  backgroundColor: genre.color,
                  color: genre.textColor,
                }}
                onClick={() =>
                  onChooseGenre({ mode: 'preset', genreId: genre.id, gradeLevel: room.gradeLevel })
                }
              >
                <span className="genre-choice-emoji">{genre.emoji}</span>
                <span className="genre-choice-name">{genre.name}</span>
                <span className="genre-choice-tag">{genre.tagline}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleCustomSubmit} className="custom-genre-bar">
            <div className="field-group" style={{ flex: 1 }}>
              <label htmlFor="custom-genre-input" className="field-label">
                Or type any custom genre / style:
              </label>
              <input
                id="custom-genre-input"
                type="text"
                className="text-input"
                placeholder="e.g. 1980s Infomercial, Cooking Competition, Sports Broadcast..."
                value={customGenre}
                onChange={(e) => setCustomGenre(e.target.value.slice(0, 48))}
                maxLength={48}
              />
            </div>
            <button
              id="btn-submit-custom-genre"
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={customGenre.trim().length < 2}
            >
              <Wand2 size={19} />
              Remix Custom
            </button>
          </form>
        </section>
      ) : (
        <section className="card choose-genre-waiting" aria-live="polite">
          <div className="waiting-leader-badge">
            <Crown size={24} color="#C98A00" fill="#FFD23F" />
            <span>{host?.avatar ?? '🍿'}</span>
          </div>
          <h1 style={{ fontSize: 'clamp(1.6rem, 3.5vw, 2.2rem)' }}>
            {host?.name ?? 'The Leader'} is choosing the genre!
          </h1>
          <p style={{ margin: 0, color: 'var(--ink-secondary)', fontWeight: 600, maxWidth: '46ch' }}>
            They can spin the Genre Wheel, pick one of the 12 genres, or invent a wild custom genre
            for your story.
          </p>
          <div className="notice-banner">
            <Sparkles size={17} />
            <span>Get ready—the story &amp; movie poster start the moment they pick!</span>
          </div>
        </section>
      )}
    </main>
  );
}
