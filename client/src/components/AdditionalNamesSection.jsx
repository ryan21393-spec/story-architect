import { formatAdditionalNamesForChapter } from '../utils/additionalNames.js';

export function AdditionalNamesSection({ additionalNames, viewChapterNumber = null }) {
  const rawNames = Array.isArray(additionalNames) ? additionalNames : [];
  const names = formatAdditionalNamesForChapter(rawNames, viewChapterNumber);

  return (
    <div className="additional-names-section">
      <div className="additional-names-heading">Additional Names &amp; Aliases</div>
      {names.length === 0 ? (
        <p className="additional-names-none">No additional names or aliases noted.</p>
      ) : (
        <div className="additional-names-list">
          {names.map((entry, idx) => (
            <div key={`${entry.name}-${idx}`} className="additional-name-item">
              <div className="additional-name-header">
                <span className="additional-name-value">{entry.name}</span>
                {entry.titleStatus === 'current' && (
                  <span className="additional-name-status status-current">Current</span>
                )}
                {entry.titleStatus === 'former' && (
                  <span className="additional-name-status status-former">Former</span>
                )}
                {entry.nameType && (
                  <span className="additional-name-type">{entry.nameType}</span>
                )}
              </div>
              {entry.etymologyAndMeaning && (
                <p className="additional-name-etymology">{entry.etymologyAndMeaning}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
