import { AlignCenter, BookOpenText, Brackets } from 'lucide-react';

export function PdfDetectionModeControl({
  value = 'standard',
  onChange,
  disabled = false,
  compact = false,
  label = 'PDF Chapter Break Format (single-file book PDFs)',
}) {
  return (
    <div className={`detection-mode-panel ${compact ? 'compact' : ''}`}>
      <div className="detection-mode-label">{label}</div>
      <div className="detection-mode-options" role="radiogroup" aria-label={label}>
        <button
          type="button"
          role="radio"
          id={compact ? 'mode-standard-compact' : 'mode-standard'}
          aria-checked={value === 'standard'}
          disabled={disabled}
          className={`detection-mode-card ${value === 'standard' ? 'active' : ''}`}
          onClick={() => onChange('standard')}
        >
          <BookOpenText size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="detection-mode-title">Standard Chapter Labels</div>
            <div className="detection-mode-desc">
              Detects headings like “Chapter 1”, “CHAPTER IV”, “Prologue”, “Part I”, or “Epilogue”.
            </div>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          id={compact ? 'mode-centered-bold-compact' : 'mode-centered-bold'}
          aria-checked={value === 'centered-bold-top'}
          disabled={disabled}
          className={`detection-mode-card ${value === 'centered-bold-top' ? 'active' : ''}`}
          onClick={() => onChange('centered-bold-top')}
        >
          <AlignCenter size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="detection-mode-title">Centered Bold Page Titles</div>
            <div className="detection-mode-desc">
              Detects unnumbered chapters where a bold title is centered at the top of a page (e.g.,{' '}
              <em>Jurassic Park</em>).
            </div>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          id={compact ? 'mode-centered-bracket-compact' : 'mode-centered-bracket'}
          aria-checked={value === 'centered-bracket-top'}
          disabled={disabled}
          className={`detection-mode-card ${value === 'centered-bracket-top' ? 'active' : ''}`}
          onClick={() => onChange('centered-bracket-top')}
        >
          <Brackets size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="detection-mode-title">Bracketed Numbers ([1], [9])</div>
            <div className="detection-mode-desc">
              Detects chapters separated by a page break with a centered number in brackets at the
              top (e.g., <em>Dungeon Crawler Carl</em>).
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
