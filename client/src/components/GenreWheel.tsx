import { useEffect, useMemo, useState } from 'react';
import { formatTokenList } from '../../../shared/freeWords.js';
import { GENRES, type Genre } from '../../../shared/genres.js';
import type { SpinState, WordEntry } from '../../../shared/types.js';

interface GenreWheelProps {
  spin: SpinState;
  words: WordEntry[];
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number,
) {
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const largeArc = endAngleDeg - startAngleDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

export function GenreWheel({ spin, words }: GenreWheelProps) {
  const [rotation, setRotation] = useState(0);
  const [transitionMs, setTransitionMs] = useState(0);
  const [isSpinning, setIsSpinning] = useState(true);
  const [landed, setLanded] = useState(false);

  const sliceAngle = 360 / GENRES.length;
  const targetIndex = Math.max(
    0,
    GENRES.findIndex((g) => g.id === spin.targetGenreId),
  );
  const targetGenre: Genre = GENRES[targetIndex] ?? GENRES[0];

  const finalAngle = useMemo(() => {
    const targetCenter = targetIndex * sliceAngle + sliceAngle / 2;
    const fullSpins = 6;
    // Small deterministic offset inside the wedge based on spinNonce
    const jitter = ((spin.spinNonce * 7) % 9) - 4;
    return fullSpins * 360 + (360 - targetCenter) + jitter;
  }, [targetIndex, sliceAngle, spin.spinNonce]);

  useEffect(() => {
    const elapsed = Math.max(0, Date.now() - spin.spinStartedAt);
    const remaining = Math.max(400, spin.spinDurationMs - elapsed);

    // Kick off CSS transition on the next animation frame so browser animates from 0 -> finalAngle
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setTransitionMs(remaining);
        setRotation(finalAngle);
      });
    });

    const landTimer = setTimeout(() => {
      setIsSpinning(false);
      setLanded(true);
    }, remaining);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(landTimer);
    };
  }, [spin.spinNonce, spin.spinStartedAt, spin.spinDurationMs, finalAngle]);

  const bulbs = useMemo(() => {
    return Array.from({ length: 24 }, (_, idx) => {
      const deg = (idx / 24) * 360 - 90;
      return polarToCartesian(210, 210, 198, deg);
    });
  }, []);

  const promptPreview = formatTokenList(words);

  return (
    <main className="card wheel-stage" aria-live="polite">
      <div>
        <h1 style={{ fontSize: 'clamp(1.85rem, 4vw, 2.5rem)', marginBottom: 6 }}>
          {landed ? 'Genre Locked In!' : 'Spinning the Genre Wheel...'}
        </h1>
        <p style={{ margin: 0, color: 'var(--ink-secondary)', fontWeight: 600, maxWidth: '52ch' }}>
          {landed
            ? 'Warming up the storyteller to remix your popcorn prompt!'
            : 'Where will your wild 1-word story land?'}
        </p>
      </div>

      <div className="wheel-container">
        {/* Top Clapper Pointer */}
        <svg
          className={`wheel-pointer ${isSpinning ? 'ticking' : ''}`}
          width="48"
          height="54"
          viewBox="0 0 48 54"
          aria-hidden="true"
        >
          <path
            d="M24 50 L6 14 C4 9 8 4 14 4 L34 4 C40 4 44 9 42 14 Z"
            fill="#FFD23F"
            stroke="#1C1B29"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="16" r="5" fill="#1C1B29" />
        </svg>

        {/* Rotating Wheel */}
        <div
          className="wheel-rotor"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition:
              transitionMs > 0
                ? `transform ${transitionMs}ms cubic-bezier(0.12, 0.88, 0.18, 1)`
                : 'none',
          }}
        >
          <svg
            className="wheel-svg"
            viewBox="0 0 420 420"
            role="img"
            aria-label={`Genre wheel spinning toward ${targetGenre.name}`}
          >
            {/* Outer Carnival Rim */}
            <circle cx="210" cy="210" r="206" fill="#1C1B29" />
            <circle cx="210" cy="210" r="190" fill="#FFFDF9" stroke="#1C1B29" strokeWidth="4" />

            {/* Marquee Rim Bulbs */}
            {bulbs.map((pt, idx) => (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r="4.2"
                fill={idx % 2 === 0 ? '#FFD23F' : '#FFFDF9'}
              />
            ))}

            {/* 12 Genre Wedges */}
            {GENRES.map((genre, idx) => {
              const startDeg = idx * sliceAngle - 90;
              const endDeg = (idx + 1) * sliceAngle - 90;
              const midDeg = startDeg + sliceAngle / 2;
              const labelPos = polarToCartesian(210, 210, 124, midDeg);
              const emojiPos = polarToCartesian(210, 210, 166, midDeg);

              return (
                <g key={genre.id}>
                  <path
                    d={describeSlice(210, 210, 186, startDeg, endDeg)}
                    fill={genre.color}
                    stroke="#1C1B29"
                    strokeWidth="2.5"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill={genre.textColor}
                    fontSize="12.5"
                    fontWeight="700"
                    fontFamily="'Fredoka', sans-serif"
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${midDeg}, ${labelPos.x}, ${labelPos.y})`}
                  >
                    {genre.name}
                  </text>
                  <text
                    x={emojiPos.x}
                    y={emojiPos.y}
                    fontSize="16"
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${midDeg + 90}, ${emojiPos.x}, ${emojiPos.y})`}
                  >
                    {genre.emoji}
                  </text>
                </g>
              );
            })}

            {/* Center Hub */}
            <circle cx="210" cy="210" r="34" fill="#FFD23F" stroke="#1C1B29" strokeWidth="4" />
            <text
              x="210"
              y="212"
              fontSize="26"
              textAnchor="middle"
              dominantBaseline="central"
            >
              🍿
            </text>
          </svg>
        </div>
      </div>

      {landed ? (
        <div
          className="genre-landed-banner"
          style={{
            backgroundColor: targetGenre.color,
            color: targetGenre.textColor,
          }}
        >
          <h2>
            {targetGenre.emoji} {targetGenre.name}
          </h2>
          <p>{targetGenre.tagline}</p>
        </div>
      ) : (
        <div
          style={{
            maxWidth: 580,
            padding: '10px 16px',
            background: 'var(--bg-surface-warm)',
            border: '2px solid var(--ink-primary)',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.92rem',
            fontWeight: 700,
            color: 'var(--ink-secondary)',
          }}
        >
          “{promptPreview}”
        </div>
      )}
    </main>
  );
}
