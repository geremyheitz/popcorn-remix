import { BookOpen, X } from 'lucide-react';
import type { RemixStory } from '../../../shared/types.js';

interface HistoryDrawerProps {
  stories: RemixStory[];
  onClose: () => void;
}

export function HistoryDrawer({ stories, onClose }: HistoryDrawerProps) {
  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Room story history"
      onClick={onClose}
    >
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={22} />
            <h2 style={{ fontSize: '1.35rem' }}>Session Storybook ({stories.length})</h2>
          </div>
          <button
            id="btn-close-history"
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close storybook drawer"
          >
            <X size={16} />
            Close
          </button>
        </div>

        <div className="drawer-content">
          {stories.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--ink-muted)' }}>
              <div style={{ fontSize: '2rem', marginBottom: 8 }}>📚</div>
              <p style={{ margin: 0, fontWeight: 700 }}>
                Your remixed stories &amp; movie posters from this room will be saved here!
              </p>
            </div>
          ) : (
            stories.map((story) => (
              <article key={story.id} className="history-story-card">
                <div
                  className="history-story-head"
                  style={{
                    backgroundColor: story.genre.color,
                    color: story.genre.textColor,
                  }}
                >
                  <span>
                    {story.genre.emoji} {story.genre.name}
                  </span>
                  <span style={{ fontSize: '0.8rem', opacity: 0.9 }}>
                    Round {story.roundNumber}
                  </span>
                </div>
                <div className="history-story-body">
                  {story.posterUrl && (
                    <img
                      src={story.posterUrl}
                      alt={`Movie poster for ${story.title}`}
                      className="history-poster-thumb"
                    />
                  )}
                  <h4>{story.title}</h4>
                  <div className="history-prompt-quote">“{story.promptText}”</div>
                  {story.body
                    .split(/\n{2,}/)
                    .filter(Boolean)
                    .map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
