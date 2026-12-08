export function AdditionalNamesSection({ additionalNames }) {
  const names = Array.isArray(additionalNames) ? additionalNames : [];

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
