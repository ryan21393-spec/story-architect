import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Lock,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatEntityDisplayLabel,
  getEntitySlotProtection,
  isEntityLocked,
  matchFilesToEntities,
  sortEntitiesForAssignment,
} from '../utils/bulkImageMatcher.js';

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function getMatchMethodText(row, entity) {
  if (!entity) return 'Unmatched — select an entity or skip';
  const label = formatEntityDisplayLabel(entity);
  if (row.matchedEntityId === row.autoMatchedEntityId) {
    if (row.matchMethod === 'type_and_name') return `Matched → ${label}`;
    if (row.matchMethod === 'chapter_slot') return `Chapter match → ${label}`;
    if (row.matchMethod === 'name') return `Name match → ${label}`;
    if (row.matchMethod === 'id') return `ID match → ${label}`;
  }
  return `Assigned → ${label}`;
}

export default function BulkUploadImagesModal({
  isOpen,
  book,
  entities = [],
  onClose,
  onUploadImage,
  onBatchComplete,
}) {
  const fileInputRef = useRef(null);
  const previewUrlsRef = useRef(new Set());

  const [rows, setRows] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [batchSummary, setBatchSummary] = useState(null);

  const sortedEntities = useMemo(() => sortEntitiesForAssignment(entities), [entities]);
  const entityById = useMemo(() => {
    const map = new Map();
    for (const ent of entities || []) {
      map.set(String(ent.id), ent);
    }
    return map;
  }, [entities]);

  const revokeAllPreviewUrls = () => {
    if (typeof URL === 'undefined' || !URL.revokeObjectURL) return;
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current.clear();
  };

  useEffect(() => {
    if (!isOpen) {
      revokeAllPreviewUrls();
      setRows([]);
      setDragActive(false);
      setIsUploading(false);
      setProgress({ completed: 0, total: 0 });
      setBatchSummary(null);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      revokeAllPreviewUrls();
    };
  }, []);

  const duplicateEntityIds = useMemo(() => {
    const counts = new Map();
    for (const row of rows) {
      if (!row.included || !row.matchedEntityId || row.status === 'uploaded') continue;
      const target = entityById.get(String(row.matchedEntityId));
      if (!target || isEntityLocked(target)) continue;
      counts.set(row.matchedEntityId, (counts.get(row.matchedEntityId) || 0) + 1);
    }
    const dups = new Set();
    for (const [entId, count] of counts.entries()) {
      if (count > 1) dups.add(entId);
    }
    return dups;
  }, [rows, entityById]);

  if (!isOpen || !book) return null;

  const appendFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const matched = matchFilesToEntities(incoming, entities);
    const enriched = matched.map((item, idx) => {
      let previewUrl = '';
      if (typeof URL !== 'undefined' && URL.createObjectURL && item.file) {
        previewUrl = URL.createObjectURL(item.file);
        previewUrlsRef.current.add(previewUrl);
      }
      return {
        ...item,
        key: `${item.key}-${Date.now()}-${idx}`,
        previewUrl,
        status: 'pending', // pending | uploading | uploaded | error
        errorMessage: '',
      };
    });

    setRows((prev) => [...prev, ...enriched]);
    setBatchSummary(null);
  };

  const handleFileInputChange = (e) => {
    appendFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (isUploading) return;
    appendFiles(e.dataTransfer?.files);
  };

  const handleRemoveRow = (rowKey) => {
    if (isUploading) return;
    setRows((prev) => {
      const target = prev.find((r) => r.key === rowKey);
      if (target?.previewUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((r) => r.key !== rowKey);
    });
    setBatchSummary(null);
  };

  const handleClearAll = () => {
    if (isUploading) return;
    revokeAllPreviewUrls();
    setRows([]);
    setBatchSummary(null);
    setProgress({ completed: 0, total: 0 });
  };

  const handleAssignEntity = (rowKey, nextEntityId) => {
    if (isUploading) return;
    const nextEntity = nextEntityId ? entityById.get(String(nextEntityId)) : null;
    const protection = getEntitySlotProtection(nextEntity);

    setRows((prev) =>
      prev.map((row) =>
        row.key === rowKey
          ? {
              ...row,
              matchedEntityId: nextEntityId,
              included: Boolean(row.supported && protection.defaultIncluded),
              status: row.status === 'error' ? 'pending' : row.status,
              errorMessage: '',
            }
          : row
      )
    );
    setBatchSummary(null);
  };

  const handleToggleIncluded = (rowKey) => {
    if (isUploading) return;
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey || !row.supported || row.status === 'uploaded') return row;
        const target = row.matchedEntityId ? entityById.get(String(row.matchedEntityId)) : null;
        if (!target || isEntityLocked(target)) {
          return { ...row, included: false };
        }
        return {
          ...row,
          included: !row.included,
          status: row.status === 'error' ? 'pending' : row.status,
          errorMessage: '',
        };
      })
    );
    setBatchSummary(null);
  };

  const pendingUploadRows = rows.filter((r) => {
    if (r.status === 'uploaded' || !r.supported || !r.matchedEntityId || !r.included) {
      return false;
    }
    const target = entityById.get(String(r.matchedEntityId));
    return Boolean(target) && !isEntityLocked(target);
  });

  const autoMatchedCount = rows.filter(
    (r) => r.matchedEntityId && r.matchedEntityId === r.autoMatchedEntityId
  ).length;
  const lockedSkippedCount = rows.filter((r) => {
    if (r.status === 'uploaded' || !r.matchedEntityId) return false;
    return isEntityLocked(entityById.get(String(r.matchedEntityId)));
  }).length;
  const existingSkippedCount = rows.filter((r) => {
    if (r.status === 'uploaded' || !r.matchedEntityId || r.included) return false;
    const target = entityById.get(String(r.matchedEntityId));
    return getEntitySlotProtection(target).protectionStatus === 'has_image';
  }).length;
  const unmatchedCount = rows.filter((r) => !r.matchedEntityId).length;
  const uploadedCount = rows.filter((r) => r.status === 'uploaded').length;
  const errorCount = rows.filter((r) => r.status === 'error').length;

  const handleStartUpload = async () => {
    if (isUploading || pendingUploadRows.length === 0 || !onUploadImage) return;

    const total = pendingUploadRows.length;
    setIsUploading(true);
    setProgress({ completed: 0, total });
    setBatchSummary(null);

    let completed = 0;
    let succeeded = 0;
    let failed = 0;

    for (const row of pendingUploadRows) {
      const latestTarget = entityById.get(String(row.matchedEntityId));
      if (!latestTarget || isEntityLocked(latestTarget)) {
        failed += 1;
        setRows((prev) =>
          prev.map((item) =>
            item.key === row.key
              ? {
                  ...item,
                  included: false,
                  status: 'error',
                  errorMessage: 'Skipped (Locked)',
                }
              : item
          )
        );
        completed += 1;
        setProgress({ completed, total });
        continue;
      }

      setRows((prev) =>
        prev.map((item) =>
          item.key === row.key ? { ...item, status: 'uploading', errorMessage: '' } : item
        )
      );

      try {
        await onUploadImage(row.matchedEntityId, row.file);
        succeeded += 1;
        setRows((prev) =>
          prev.map((item) =>
            item.key === row.key ? { ...item, status: 'uploaded', errorMessage: '' } : item
          )
        );
      } catch (err) {
        failed += 1;
        setRows((prev) =>
          prev.map((item) =>
            item.key === row.key
              ? {
                  ...item,
                  status: 'error',
                  errorMessage: err?.message || 'Upload failed.',
                }
              : item
          )
        );
      }

      completed += 1;
      setProgress({ completed, total });
    }

    const skippedCount = rows.length - total;
    setIsUploading(false);
    setBatchSummary({ uploadedCount: succeeded, failedCount: failed, skippedCount });
    onBatchComplete?.({ uploadedCount: succeeded, failedCount: failed, skippedCount });
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-upload-images-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isUploading) onClose();
      }}
    >
      <div className="modal-dialog modal-wide">
        <div className="modal-header">
          <div>
            <div className="page-eyebrow">{book.title} &middot; Batch Artwork Import</div>
            <h2 id="bulk-upload-images-title" style={{ margin: 0, fontSize: '1.35rem' }}>
              Bulk Upload Images
            </h2>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close Bulk Upload Images dialog"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <input
            ref={fileInputRef}
            id="bulk-upload-images-input"
            type="file"
            multiple
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFileInputChange}
          />

          {rows.length === 0 ? (
            <div
              className={`bulk-upload-dropzone ${dragActive ? 'drag-active' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
            >
              <div className="empty-state-icon" style={{ margin: '0 auto 12px' }}>
                <ImagePlus size={26} />
              </div>
              <h3 style={{ marginBottom: 6 }}>Select or drop multiple generated images</h3>
              <p className="bulk-upload-hint">
                Supports <code>.png</code>, <code>.jpg</code>, and <code>.webp</code>. Filenames
                such as <code>character_john_doe.png</code> auto-match by{' '}
                <code>{'{type}_{name}'}</code>, then fall back to <code>{'{name}'}</code> or entity{' '}
                <code>id</code>. Existing and locked images are protected from accidental overwrite.
              </p>
              <button
                type="button"
                id="bulk-upload-select-files-btn"
                className="btn btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                Choose Image Files
              </button>
            </div>
          ) : (
            <>
              <div className="bulk-upload-toolbar">
                <div className="bulk-upload-summary-pills">
                  <span className="badge badge-neutral">{rows.length} selected</span>
                  <span className="badge badge-new">
                    {pendingUploadRows.length} ready to upload
                  </span>
                  {autoMatchedCount > 0 && (
                    <span className="badge badge-reused">{autoMatchedCount} auto-matched</span>
                  )}
                  {lockedSkippedCount > 0 && (
                    <span className="badge badge-locked">{lockedSkippedCount} locked (skipped)</span>
                  )}
                  {existingSkippedCount > 0 && (
                    <span className="badge badge-custom">{existingSkippedCount} already have image</span>
                  )}
                  {unmatchedCount > 0 && (
                    <span className="badge badge-custom">{unmatchedCount} unmatched</span>
                  )}
                  {uploadedCount > 0 && (
                    <span className="badge badge-new">{uploadedCount} uploaded</span>
                  )}
                  {errorCount > 0 && (
                    <span className="badge badge-locked">{errorCount} failed</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus size={14} />
                    Add More Files
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isUploading}
                    onClick={handleClearAll}
                  >
                    <Trash2 size={14} />
                    Clear All
                  </button>
                </div>
              </div>

              {duplicateEntityIds.size > 0 && (
                <div className="banner banner-warning" style={{ marginBottom: 0 }}>
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    Multiple checked files are currently assigned to the same entity. Files upload
                    in order, so the last file for that entity will overwrite earlier ones (or
                    uncheck extras to skip).
                  </div>
                </div>
              )}

              {isUploading && (
                <div className="banner banner-info" style={{ marginBottom: 0, flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                    <Loader2 size={18} className="spin" />
                    <strong>
                      Uploading {Math.min(progress.completed + 1, progress.total)} / {progress.total}...
                    </strong>
                    <span style={{ marginLeft: 'auto', fontSize: '0.82rem' }}>{progressPct}%</span>
                  </div>
                  <div className="progress-track" style={{ width: '100%' }}>
                    <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              )}

              {!isUploading && batchSummary && (
                <div
                  className={`banner ${batchSummary.failedCount > 0 ? 'banner-warning' : 'banner-info'}`}
                  style={{ marginBottom: 0 }}
                >
                  {batchSummary.failedCount > 0 ? (
                    <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  ) : (
                    <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  )}
                  <div>
                    <strong>Batch complete:</strong> {batchSummary.uploadedCount} image
                    {batchSummary.uploadedCount === 1 ? '' : 's'} compressed to WebP and saved
                    {batchSummary.skippedCount > 0 ? `, ${batchSummary.skippedCount} skipped` : ''}
                    {batchSummary.failedCount > 0 ? `, ${batchSummary.failedCount} failed` : ''}.
                  </div>
                </div>
              )}

              <div className="bulk-upload-list">
                {rows.map((row) => {
                  const targetEntity = row.matchedEntityId
                    ? entityById.get(String(row.matchedEntityId))
                    : null;
                  const protection = getEntitySlotProtection(targetEntity);
                  const isLockedTarget = protection.isLocked;
                  const hasExistingImage = protection.hasExistingImage;
                  const isUnmatched = !targetEntity;
                  const canCheck =
                    !isUploading &&
                    row.status !== 'uploaded' &&
                    row.supported &&
                    Boolean(targetEntity) &&
                    !isLockedTarget;
                  const effectiveChecked = Boolean(row.included && Boolean(targetEntity) && !isLockedTarget && row.supported);

                  return (
                    <div
                      key={row.key}
                      className={`bulk-upload-row ${
                        row.status === 'uploaded'
                          ? 'is-uploaded'
                          : row.status === 'error' || !row.supported
                            ? 'is-error'
                            : isLockedTarget
                              ? 'is-locked-skip'
                              : isUnmatched
                                ? 'is-unmatched'
                                : hasExistingImage && !effectiveChecked
                                  ? 'is-existing-skip'
                                  : ''
                      }`}
                    >
                      <label
                        className="bulk-upload-check-wrap"
                        title={
                          isLockedTarget
                            ? 'Skipped (Locked) — unlock the entity image first to replace it'
                            : hasExistingImage && !effectiveChecked
                              ? 'Already has image — check to overwrite'
                              : isUnmatched
                                ? 'Select a target entity first'
                                : 'Include in bulk upload'
                        }
                      >
                        <input
                          type="checkbox"
                          className="bulk-upload-checkbox"
                          checked={effectiveChecked}
                          disabled={!canCheck}
                          onChange={() => handleToggleIncluded(row.key)}
                          aria-label={`Include ${row.filename} in bulk upload`}
                        />
                      </label>

                      <div className="bulk-upload-thumb">
                        {row.previewUrl ? (
                          <img src={row.previewUrl} alt={row.filename} />
                        ) : (
                          <ImagePlus size={20} />
                        )}
                      </div>

                      <div className="bulk-upload-info">
                        <div className="bulk-upload-filename-row">
                          <span className="bulk-upload-filename" title={row.filename}>
                            {row.filename}
                          </span>
                          <span className="bulk-upload-filesize">
                            {formatBytes(row.file?.size)}
                          </span>
                        </div>

                        <div className="bulk-upload-status-line">
                          {row.status === 'uploaded' ? (
                            <span className="badge badge-new">
                              <CheckCircle2 size={12} />
                              Uploaded to {formatEntityDisplayLabel(targetEntity)}
                            </span>
                          ) : row.status === 'uploading' ? (
                            <span className="badge badge-main-plot">
                              <Loader2 size={12} className="spin" />
                              Uploading &amp; compressing…
                            </span>
                          ) : row.status === 'error' ? (
                            <span className="badge badge-locked">
                              <AlertTriangle size={12} />
                              {row.errorMessage || 'Upload failed'}
                            </span>
                          ) : !row.supported ? (
                            <span className="badge badge-locked">
                              <AlertTriangle size={12} />
                              Unsupported file type (PNG, JPG, WebP only)
                            </span>
                          ) : isLockedTarget ? (
                            <>
                              <span
                                className="badge badge-locked"
                                title="Locked slots cannot be overwritten during bulk upload"
                              >
                                <Lock size={11} />
                                Skipped (Locked)
                              </span>
                              <span className="badge badge-reused">
                                {formatEntityDisplayLabel(targetEntity)}
                              </span>
                            </>
                          ) : hasExistingImage && !effectiveChecked ? (
                            <>
                              <span className="badge badge-custom">
                                Already has image — skip
                              </span>
                              <span className="badge badge-reused">
                                {getMatchMethodText(row, targetEntity)}
                              </span>
                            </>
                          ) : hasExistingImage && effectiveChecked ? (
                            <>
                              <span className="badge badge-custom">
                                Will overwrite existing image
                              </span>
                              <span className="badge badge-reused">
                                {getMatchMethodText(row, targetEntity)}
                              </span>
                            </>
                          ) : (
                            <span
                              className={`badge ${
                                isUnmatched ? 'badge-custom' : 'badge-reused'
                              }`}
                            >
                              {getMatchMethodText(row, targetEntity)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="bulk-upload-assign">
                        <label className="sr-only" htmlFor={`assign-${row.key}`}>
                          Target entity for {row.filename}
                        </label>
                        <select
                          id={`assign-${row.key}`}
                          className={`bulk-upload-select ${isUnmatched ? 'needs-attention' : ''}`}
                          value={row.matchedEntityId}
                          disabled={
                            isUploading || row.status === 'uploaded' || !row.supported
                          }
                          onChange={(e) => handleAssignEntity(row.key, e.target.value)}
                        >
                          <option value="">-- Skip this file --</option>
                          {sortedEntities.map((ent) => (
                            <option key={ent.id} value={String(ent.id)}>
                              {formatEntityDisplayLabel(ent)}
                              {ent.metadata_json?.imageLocked
                                ? ' (Locked)'
                                : ent.image_url
                                  ? ' (Has image)'
                                  : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        className="icon-btn"
                        disabled={isUploading || row.status === 'uploading'}
                        onClick={() => handleRemoveRow(row.key)}
                        title="Remove file from list"
                        aria-label={`Remove ${row.filename}`}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
            {rows.length === 0
              ? `Matching against ${entities.length} entities in "${book.title}".`
              : isUploading
                ? `Uploading ${Math.min(progress.completed + 1, progress.total)} / ${progress.total}... (sequentially compressed to WebP)`
                : pendingUploadRows.length > 0
                  ? `${pendingUploadRows.length} image${pendingUploadRows.length === 1 ? '' : 's'} will upload sequentially.`
                  : uploadedCount > 0
                    ? `${uploadedCount} image${uploadedCount === 1 ? '' : 's'} uploaded.`
                    : 'Assign unmatched files or select more images to upload.'}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={isUploading}
              onClick={onClose}
            >
              {uploadedCount > 0 && pendingUploadRows.length === 0 ? 'Done' : 'Cancel'}
            </button>

            <button
              type="button"
              id="bulk-upload-confirm-btn"
              className="btn btn-primary"
              disabled={isUploading || pendingUploadRows.length === 0}
              onClick={handleStartUpload}
            >
              {isUploading ? (
                <>
                  <Loader2 size={16} className="spin" />
                  <span>
                    Uploading {Math.min(progress.completed + 1, progress.total)} / {progress.total}...
                  </span>
                </>
              ) : (
                <>
                  <Upload size={16} />
                  <span>
                    Upload Matched Images ({pendingUploadRows.length})
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
