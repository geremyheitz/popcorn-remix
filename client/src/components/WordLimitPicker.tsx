import { useState } from 'react';

interface WordLimitPickerProps {
  idPrefix: string;
  value: number; // 0 = unlimited, >= 1 = max tokens per turn
  onChange: (nextValue: number) => void;
}

export function WordLimitPicker({ idPrefix, value, onChange }: WordLimitPickerProps) {
  const isPreset = value === 1 || value === 3 || value === 0;
  const [customMode, setCustomMode] = useState(!isPreset);
  const [customDraft, setCustomDraft] = useState<string>(!isPreset ? String(value) : '5');

  const activeMode: '1' | '3' | '0' | 'custom' = customMode
    ? 'custom'
    : value === 1
      ? '1'
      : value === 3
        ? '3'
        : value === 0
          ? '0'
          : 'custom';

  const selectPreset = (presetVal: 1 | 3 | 0) => {
    setCustomMode(false);
    onChange(presetVal);
  };

  const selectCustom = () => {
    setCustomMode(true);
    const parsed = Math.max(1, Math.min(50, Number.parseInt(customDraft, 10) || 5));
    setCustomDraft(String(parsed));
    onChange(parsed);
  };

  const handleCustomChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '').slice(0, 2);
    setCustomDraft(digitsOnly);
    const parsed = Number.parseInt(digitsOnly, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 50) {
      onChange(parsed);
    }
  };

  return (
    <div className="word-limit-picker">
      <div className="segmented-pills segmented-pills-4" role="radiogroup" aria-label="Word limit per turn">
        <button
          id={`${idPrefix}-limit-1`}
          type="button"
          role="radio"
          aria-checked={activeMode === '1'}
          className={`seg-pill ${activeMode === '1' ? 'active' : ''}`}
          onClick={() => selectPreset(1)}
        >
          1
        </button>
        <button
          id={`${idPrefix}-limit-3`}
          type="button"
          role="radio"
          aria-checked={activeMode === '3'}
          className={`seg-pill ${activeMode === '3' ? 'active' : ''}`}
          onClick={() => selectPreset(3)}
        >
          3
        </button>
        <button
          id={`${idPrefix}-limit-0`}
          type="button"
          role="radio"
          aria-checked={activeMode === '0'}
          className={`seg-pill ${activeMode === '0' ? 'active' : ''}`}
          onClick={() => selectPreset(0)}
        >
          Unlimited
        </button>
        <button
          id={`${idPrefix}-limit-custom`}
          type="button"
          role="radio"
          aria-checked={activeMode === 'custom'}
          className={`seg-pill ${activeMode === 'custom' ? 'active' : ''}`}
          onClick={selectCustom}
        >
          Custom
        </button>
      </div>

      {activeMode === 'custom' && (
        <div className="custom-limit-row">
          <label htmlFor={`${idPrefix}-custom-limit-input`} className="custom-limit-label">
            Max words per turn (1–50):
          </label>
          <input
            id={`${idPrefix}-custom-limit-input`}
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            className="text-input custom-limit-input"
            value={customDraft}
            onChange={(e) => handleCustomChange(e.target.value)}
            onBlur={() => {
              const parsed = Math.max(1, Math.min(50, Number.parseInt(customDraft, 10) || 5));
              setCustomDraft(String(parsed));
              onChange(parsed);
            }}
          />
        </div>
      )}
    </div>
  );
}
