import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Lock,
  Pause,
  Play,
  Search,
  StopCircle,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatEntityDisplayLabel,
  getEntitySlotProtection,
  isEntityLocked,
  matchFilesToEntitiesAsync,
  runImageConcurrencyQueue,
  shouldSkipBatchRow,
  sortEntitiesForAssignment,
} from '../utils/bulkImageMatcher.js';

const MAX_UPLOAD_CONCURRENCY = 5;
const UPLOAD_COMMIT_CHUNK_SIZE = 10;
const UPLOAD_YIELD_MS = 20;
const UPLOAD_MAX_RETRIES = 1;
const ROWS_PER_PAGE = 25;
const PICKER_MAX_OPTIONS = 80;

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

const LazyFileThumb = memo(function LazyFileThumb({ file, filename }) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    if (!file || typeof URL === 'undefined' || !URL.createObjectURL) {
      setUrl('');
      return undefined;
    }
    const nextUrl = URL.createObjectURL(file);
    setUrl(nextUrl);
    return () => {
      if (URL.revokeObjectURL) {
        URL.revokeObjectURL(nextUrl);
      }
    };
  }, [file]);

  return (
    <div className="bulk-upload-thumb">
      {url ? (
        <img src={url} alt={filename} loading="lazy" decoding="async" />
      ) : (
        <ImagePlus size={20} />
      )}
    </div>
  );
});

function SearchableEntityPicker({
  rowKey,
  filename,
  value,
  targetEntity,
  sortedEntities,
  disabled,
  needsAttention,
  isOpen,
  onToggleOpen,
  onSelect,
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  const filteredOptions = useMemo(() => {
    if (!isOpen) return [];
    const q = query.trim().toLowerCase();
    const matches = [];
    for (const ent of sortedEntities) {
      const label = formatEntityDisplayLabel(ent);
      if (!q || label.toLowerCase().includes(q)) {
        matches.push({ ent, label });
        if (matches.length >= PICKER_MAX_OPTIONS) break;
      }
    }
    return matches;
  }, [isOpen, query, sortedEntities]);

  const triggerLabel = targetEntity
    ? `${formatEntityDisplayLabel(targetEntity)}${
        targetEntity.metadata_json?.imageLocked
          ? ' (Locked)'
          : targetEntity.image_url
            ? ' (Has image)'
            : ''
      }`
    : '-- Skip this file --';

  return (
    <div className="bulk-entity-picker">
      <button
        type="button"
        id={`assign-${rowKey}`}
        className={`bulk-upload-select bulk-picker-trigger ${
          needsAttention ? 'needs-attention' : ''
        }`}
        disabled={disabled}
        onClick={() => onToggleOpen(isOpen ? null : rowKey)}
        aria-expanded={isOpen}
        aria-label={`Target entity for ${filename}: ${triggerLabel}`}
        title={triggerLabel}
      >
        <span className="bulk-picker-trigger-label">{triggerLabel}</span>
        <ChevronDown size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
      </button>

      {isOpen && !disabled && (
        <div className="bulk-picker-popover" role="listbox" aria-label={`Assign ${filename}`}>
          <div className="bulk-picker-search-wrap">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              className="bulk-picker-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  onToggleOpen(null);
                }
              }}
              placeholder={`Search ${sortedEntities.length} entities…`}
              autoFocus
            />
          </div>

          <div className="bulk-picker-options">
            <button
              type="button"
              className={`bulk-picker-option ${!value ? 'is-selected' : ''}`}
              onClick={() => {
                onSelect(rowKey, '');
                onToggleOpen(null);
              }}
            >
              -- Skip this file --
            </button>

            {filteredOptions.map(({ ent, label }) => {
              const entId = String(ent.id);
              const suffix = ent.metadata_json?.imageLocked
                ? ' (Locked)'
                : ent.image_url
                  ? ' (Has image)'
                  : '';
              return (
                <button
                  key={entId}
                  type="button"
                  className={`bulk-picker-option ${value === entId ? 'is-selected' : ''}`}
                  onClick={() => {
                    onSelect(rowKey, entId);
                    onToggleOpen(null);
                  }}
                >
                  {label}
                  {suffix}
                </button>
              );
            })}

            {filteredOptions.length === 0 && (
              <div className="bulk-picker-empty">No matching entities found.</div>
            )}
            {filteredOptions.length >= PICKER_MAX_OPTIONS && (
              <div className="bulk-picker-empty">
                Showing first {PICKER_MAX_OPTIONS} matches — type to narrow results.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BulkUploadImagesModal({
  isOpen,
  book,
  entities = [],
  onClose,
  onUploadImage,
  onBatchEntitiesSaved,
  onBatchComplete,
}) {
  const fileInputRef = useRef(null);
  const uploadAbortRef = useRef(null);
  const matchAbortRef = useRef(null);
  const isPausedRef = useRef(false);
  const cancelRequestedRef = useRef(false);
  const resumeWaitersRef = useRef([]);
  const initialSkippedRef = useRef(0);
  const latestEntitiesRef = useRef(entities);
  latestEntitiesRef.current = entities;

  const [rows, setRows] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [isMatching, setIsMatching] = useState(false);
  const [matchingProgress, setMatchingProgress] = useState({ matched: 0, total: 0 });
  const [isUploading, setIsUploading] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [progress, setProgress] = useState({
    processed: 0,
    total: 0,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    retries: 0,
    activeCount: 0,
    paused: false,
  });
  const [batchSummary, setBatchSummary] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all'); // all | ready | unmatched | skipped | uploaded | failed
  const [currentPage, setCurrentPage] = useState(1);
  const [openPickerKey, setOpenPickerKey] = useState(null);

  const sortedEntities = useMemo(() => sortEntitiesForAssignment(entities), [entities]);
  const entityById = useMemo(() => {
    const map = new Map();
    for (const ent of entities || []) {
      map.set(String(ent.id), ent);
    }
    return map;
  }, [entities]);

  const latestEntityByIdRef = useRef(entityById);
  latestEntityByIdRef.current = entityById;

  const wakePausedWorkers = () => {
    const waiters = resumeWaitersRef.current.splice(0, resumeWaitersRef.current.length);
    for (const resolve of waiters) {
      resolve();
    }
  };

  useEffect(() => {
    if (!isOpen) {
      isPausedRef.current = false;
      cancelRequestedRef.current = false;
      uploadAbortRef.current?.abort();
      matchAbortRef.current?.abort();
      wakePausedWorkers();
      setRows([]);
      setDragActive(false);
      setIsMatching(false);
      setMatchingProgress({ matched: 0, total: 0 });
      setIsUploading(false);
      setIsPaused(false);
      setIsCancelling(false);
      setProgress({
        processed: 0,
        total: 0,
        succeeded: 0,
        failed: 0,
        skipped: 0,
        retries: 0,
        activeCount: 0,
        paused: false,
      });
      setBatchSummary(null);
      setActiveFilter('all');
      setCurrentPage(1);
      setOpenPickerKey(null);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      isPausedRef.current = false;
      cancelRequestedRef.current = false;
      uploadAbortRef.current?.abort();
      matchAbortRef.current?.abort();
      wakePausedWorkers();
    };
  }, []);

  const rowEvaluations = useMemo(() => {
    const readyRows = [];
    const duplicateCounts = new Map();
    let autoMatchedCount = 0;
    let lockedSkippedCount = 0;
    let existingSkippedCount = 0;
    let unmatchedCount = 0;
    let uploadedCount = 0;
    let errorCount = 0;

    for (const row of rows) {
      const targetEntity = row.matchedEntityId
        ? entityById.get(String(row.matchedEntityId))
        : null;
      const protection = getEntitySlotProtection(targetEntity);

      if (row.matchedEntityId && row.matchedEntityId === row.autoMatchedEntityId) {
        autoMatchedCount += 1;
      }
      if (row.status === 'uploaded') uploadedCount += 1;
      if (row.status === 'error') errorCount += 1;
      if (!targetEntity) unmatchedCount += 1;

      if (row.status !== 'uploaded' && targetEntity) {
        if (protection.isLocked) {
          lockedSkippedCount += 1;
        } else if (
          protection.hasExistingImage &&
          (!row.included || !row.forceOverwrite)
        ) {
          existingSkippedCount += 1;
        }
      }

      const skipCheck = shouldSkipBatchRow(row, targetEntity);
      if (!skipCheck.skip) {
        readyRows.push(row);
        duplicateCounts.set(
          row.matchedEntityId,
          (duplicateCounts.get(row.matchedEntityId) || 0) + 1
        );
      }
    }

    const duplicateEntityIds = new Set();
    for (const [entId, count] of duplicateCounts.entries()) {
      if (count > 1) duplicateEntityIds.add(entId);
    }

    return {
      readyRows,
      duplicateEntityIds,
      autoMatchedCount,
      lockedSkippedCount,
      existingSkippedCount,
      unmatchedCount,
      uploadedCount,
      errorCount,
    };
  }, [rows, entityById]);

  const filteredRows = useMemo(() => {
    if (activeFilter === 'all') return rows;
    return rows.filter((row) => {
      const target = row.matchedEntityId
        ? entityById.get(String(row.matchedEntityId))
        : null;
      const protection = getEntitySlotProtection(target);
      if (activeFilter === 'ready') {
        return !shouldSkipBatchRow(row, target).skip;
      }
      if (activeFilter === 'unmatched') {
        return !target;
      }
      if (activeFilter === 'skipped') {
        return (
          row.status !== 'uploaded' &&
          Boolean(target) &&
          (protection.isLocked ||
            (protection.hasExistingImage && (!row.included || !row.forceOverwrite)) ||
            !row.included)
        );
      }
      if (activeFilter === 'uploaded') {
        return row.status === 'uploaded';
      }
      if (activeFilter === 'failed') {
        return row.status === 'error';
      }
      return true;
    });
  }, [rows, activeFilter, entityById]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / ROWS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * ROWS_PER_PAGE;
  const visibleRows = useMemo(
    () => filteredRows.slice(pageStart, pageStart + ROWS_PER_PAGE),
    [filteredRows, pageStart]
  );

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  if (!isOpen || !book) return null;

  const appendFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0 || isUploading || isMatching) return;

    matchAbortRef.current?.abort();
    const controller = new AbortController();
    matchAbortRef.current = controller;

    setIsMatching(true);
    setMatchingProgress({ matched: 0, total: incoming.length });
    setBatchSummary(null);
    setOpenPickerKey(null);

    try {
      const matched = await matchFilesToEntitiesAsync(
        incoming,
        latestEntitiesRef.current,
        {
          chunkSize: 100,
          keySuffix: `-${Date.now()}`,
          signal: controller.signal,
          onProgress: ({ matched: count, total }) => {
            setMatchingProgress({ matched: count, total });
          },
        }
      );

      if (controller.signal.aborted) return;

      const enriched = matched.map((item) => ({
        ...item,
        status: 'pending', // pending | uploaded | skipped | error
        errorMessage: '',
      }));

      setRows((prev) => [...prev, ...enriched]);
      setCurrentPage(1);
    } finally {
      if (matchAbortRef.current === controller) {
        matchAbortRef.current = null;
      }
      setIsMatching(false);
    }
  };

  const handleFileInputChange = (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length > 0) appendFiles(files);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (isUploading || isMatching) return;
    appendFiles(e.dataTransfer?.files);
  };

  const handleRemoveRow = (rowKey) => {
    if (isUploading) return;
    setRows((prev) => prev.filter((r) => r.key !== rowKey));
    if (openPickerKey === rowKey) setOpenPickerKey(null);
    setBatchSummary(null);
  };

  const handleClearAll = () => {
    if (isUploading) return;
    setRows([]);
    setBatchSummary(null);
    setActiveFilter('all');
    setCurrentPage(1);
    setOpenPickerKey(null);
    setProgress({
      processed: 0,
      total: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
      retries: 0,
      activeCount: 0,
      paused: false,
    });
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
              forceOverwrite: false,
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
          return { ...row, included: false, forceOverwrite: false };
        }
        const nextIncluded = !row.included;
        const protection = getEntitySlotProtection(target);
        return {
          ...row,
          included: nextIncluded,
          forceOverwrite: Boolean(nextIncluded && protection.hasExistingImage),
          status: row.status === 'error' ? 'pending' : row.status,
          errorMessage: '',
        };
      })
    );
    setBatchSummary(null);
  };

  const waitUntilResumed = (signal) => {
    if (!isPausedRef.current || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const onAbort = () => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve();
      };
      const wrappedResolve = () => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve();
      };
      resumeWaitersRef.current.push(wrappedResolve);
      signal?.addEventListener?.('abort', onAbort, { once: true });
    });
  };

  const handleTogglePause = () => {
    if (!isUploading || isCancelling) return;
    const nextPaused = !isPausedRef.current;
    isPausedRef.current = nextPaused;
    setIsPaused(nextPaused);
    setProgress((prev) => ({ ...prev, paused: nextPaused }));
    if (!nextPaused) {
      wakePausedWorkers();
    }
  };

  const handleCancelUpload = () => {
    if (!isUploading || isCancelling) return;
    cancelRequestedRef.current = true;
    setIsCancelling(true);
    isPausedRef.current = false;
    setIsPaused(false);
    wakePausedWorkers();
  };

  const handleStartUpload = async () => {
    const queue = rowEvaluations.readyRows;
    if (isUploading || isMatching || queue.length === 0 || !onUploadImage) return;

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    isPausedRef.current = false;
    cancelRequestedRef.current = false;
    setIsPaused(false);

    const readyKeys = new Set(queue.map((r) => r.key));
    initialSkippedRef.current = rows.filter(
      (r) => r.status !== 'uploaded' && !readyKeys.has(r.key)
    ).length;

    const total = queue.length;

    setIsUploading(true);
    setIsCancelling(false);
    setOpenPickerKey(null);
    setProgress({
      processed: 0,
      total,
      succeeded: 0,
      failed: 0,
      skipped: 0,
      retries: 0,
      activeCount: 0,
      paused: false,
    });
    setBatchSummary(null);

    const summary = await runImageConcurrencyQueue({
      items: queue,
      concurrency: MAX_UPLOAD_CONCURRENCY,
      commitChunkSize: UPLOAD_COMMIT_CHUNK_SIZE,
      yieldMs: UPLOAD_YIELD_MS,
      maxRetries: UPLOAD_MAX_RETRIES,
      signal: controller.signal,
      isPaused: () => isPausedRef.current,
      waitUntilResumed,
      shouldCancel: () => cancelRequestedRef.current,
      shouldSkip: (row) => {
        const liveEntity = latestEntityByIdRef.current.get(String(row.matchedEntityId));
        return shouldSkipBatchRow(row, liveEntity);
      },
      processItem: async (row, signal) => {
        return onUploadImage(row.matchedEntityId, row.file, { signal });
      },
      onProgress: (nextProgress) => {
        setProgress(nextProgress);
      },
      onBatchComplete: ({ results }) => {
        const statusByKey = new Map();
        const savedEntities = [];

        for (const r of results) {
          if (r.status === 'uploaded') {
            statusByKey.set(r.item.key, { status: 'uploaded', errorMessage: '' });
            if (r.result?.id) savedEntities.push(r.result);
          } else if (r.status === 'error') {
            statusByKey.set(r.item.key, {
              status: 'error',
              errorMessage: r.error?.message || 'Upload failed after retry.',
            });
          } else if (r.status === 'skipped') {
            statusByKey.set(r.item.key, {
              status: r.reason === 'already_uploaded' ? 'uploaded' : 'pending',
              errorMessage: '',
            });
          }
        }

        if (savedEntities.length > 0) {
          onBatchEntitiesSaved?.(savedEntities);
        }

        if (statusByKey.size > 0) {
          setRows((prev) =>
            prev.map((item) => {
              const next = statusByKey.get(item.key);
              return next ? { ...item, ...next } : item;
            })
          );
        }
      },
    });

    if (uploadAbortRef.current === controller) {
      uploadAbortRef.current = null;
    }
    isPausedRef.current = false;
    cancelRequestedRef.current = false;
    setIsPaused(false);
    wakePausedWorkers();

    const totalSkipped = initialSkippedRef.current + summary.skipped;

    setIsUploading(false);
    setIsCancelling(false);
    setBatchSummary({
      uploadedCount: summary.succeeded,
      failedCount: summary.failed,
      skippedCount: Math.max(0, totalSkipped),
      cancelled: summary.cancelled,
    });
    onBatchComplete?.({
      uploadedCount: summary.succeeded,
      failedCount: summary.failed,
      skippedCount: Math.max(0, totalSkipped),
      cancelled: summary.cancelled,
    });
  };

  const {
    readyRows,
    duplicateEntityIds,
    autoMatchedCount,
    lockedSkippedCount,
    existingSkippedCount,
    unmatchedCount,
    uploadedCount,
    errorCount,
  } = rowEvaluations;

  const pendingUploadCount = readyRows.length;
  const progressPct =
    progress.total > 0
      ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
      : 0;

  const activeSkippedDisplay = initialSkippedRef.current + progress.skipped;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-upload-images-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isUploading && !isMatching) onClose();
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
            disabled={isUploading || isMatching}
            aria-label="Close Bulk Upload Images dialog"
          >
            <X size={20} />
          </button>
        </div>

        <div
          className="modal-body"
          onDragOver={(e) => {
            if (!isUploading && !isMatching) {
              e.preventDefault();
              setDragActive(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.target === e.currentTarget) {
              setDragActive(false);
            }
          }}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            id="bulk-upload-images-input"
            type="file"
            multiple
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFileInputChange}
          />

          {isMatching && (
            <div className="banner banner-info" style={{ marginBottom: 0 }}>
              <Loader2 size={18} className="spin" />
              <div>
                <strong>
                  Matching {matchingProgress.matched} / {matchingProgress.total} files…
                </strong>{' '}
                Processing in chunks so the browser stays responsive.
              </div>
            </div>
          )}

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
                Supports <code>.png</code>, <code>.jpg</code>, and <code>.webp</code> (scales cleanly
                to 1,500+ images, up to {MAX_UPLOAD_CONCURRENCY} concurrent uploads with automatic
                retry). Already uploaded and locked images are skipped automatically.
              </p>
              <button
                type="button"
                id="bulk-upload-select-files-btn"
                className="btn btn-primary"
                disabled={isMatching}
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
                  <span className="badge badge-new">{pendingUploadCount} ready to upload</span>
                  {autoMatchedCount > 0 && (
                    <span className="badge badge-reused">{autoMatchedCount} auto-matched</span>
                  )}
                  {lockedSkippedCount > 0 && (
                    <span className="badge badge-locked">{lockedSkippedCount} locked (skipped)</span>
                  )}
                  {existingSkippedCount > 0 && (
                    <span className="badge badge-custom">
                      {existingSkippedCount} already have image
                    </span>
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
                    disabled={isUploading || isMatching}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus size={14} />
                    Add More Files
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isUploading || isMatching}
                    onClick={handleClearAll}
                  >
                    <Trash2 size={14} />
                    Clear All
                  </button>
                </div>
              </div>

              <div className="bulk-upload-filter-tabs" role="tablist" aria-label="Filter image queue">
                {[
                  { id: 'all', label: `All (${rows.length})` },
                  { id: 'ready', label: `Ready (${pendingUploadCount})` },
                  { id: 'unmatched', label: `Unmatched (${unmatchedCount})` },
                  {
                    id: 'skipped',
                    label: `Skipped (${lockedSkippedCount + existingSkippedCount})`,
                  },
                  { id: 'uploaded', label: `Uploaded (${uploadedCount})` },
                  ...(errorCount > 0 ? [{ id: 'failed', label: `Failed (${errorCount})` }] : []),
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === tab.id}
                    className={`ingest-tab ${activeFilter === tab.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveFilter(tab.id);
                      setCurrentPage(1);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {duplicateEntityIds.size > 0 && (
                <div className="banner banner-warning" style={{ marginBottom: 0 }}>
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    Multiple checked files target the same entity. Files upload in order, so the
                    last file will overwrite earlier ones (or uncheck extras to skip).
                  </div>
                </div>
              )}

              {isUploading && (
                <div
                  className="banner banner-info"
                  style={{ marginBottom: 0, flexDirection: 'column', gap: 10 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      flexWrap: 'wrap',
                    }}
                  >
                    {isPaused ? (
                      <Pause size={18} style={{ flexShrink: 0 }} />
                    ) : (
                      <Loader2 size={18} className="spin" style={{ flexShrink: 0 }} />
                    )}
                    <strong id="bulk-upload-progress-counter">
                      {isCancelling
                        ? `Cancelling… Uploaded ${progress.succeeded} / ${progress.total}`
                        : isPaused
                          ? `Paused — Uploaded ${progress.succeeded} / ${progress.total}`
                          : `Uploaded ${progress.succeeded} / ${progress.total}`}
                    </strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                      Max {MAX_UPLOAD_CONCURRENCY} concurrent &middot; auto-retries failed once
                    </span>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        marginLeft: 'auto',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        className={`badge ${progress.failed > 0 ? 'badge-locked' : 'badge-neutral'}`}
                        id="bulk-upload-failed-count"
                      >
                        {progress.failed} failed
                      </span>
                      <span className="badge badge-neutral" id="bulk-upload-skipped-count">
                        {activeSkippedDisplay} skipped
                      </span>
                      <span style={{ fontSize: '0.82rem', fontWeight: 700, minWidth: 36, textAlign: 'right' }}>
                        {progressPct}%
                      </span>
                      <button
                        type="button"
                        id="bulk-upload-pause-btn"
                        className={`btn btn-sm ${isPaused ? 'btn-primary' : 'btn-secondary'}`}
                        disabled={isCancelling}
                        onClick={handleTogglePause}
                      >
                        {isPaused ? <Play size={14} /> : <Pause size={14} />}
                        {isPaused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        id="bulk-upload-cancel-btn"
                        className="btn btn-danger btn-sm"
                        disabled={isCancelling}
                        onClick={handleCancelUpload}
                      >
                        <StopCircle size={14} />
                        {isCancelling ? 'Cancelling…' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                  <div className="progress-track" style={{ width: '100%' }}>
                    <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              )}

              {!isUploading && batchSummary && (
                <div
                  className={`banner ${
                    batchSummary.failedCount > 0 || batchSummary.cancelled
                      ? 'banner-warning'
                      : 'banner-info'
                  }`}
                  style={{ marginBottom: 0 }}
                >
                  {batchSummary.failedCount > 0 || batchSummary.cancelled ? (
                    <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  ) : (
                    <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  )}
                  <div>
                    <strong>
                      {batchSummary.cancelled ? 'Upload cancelled (progress saved):' : 'Batch complete:'}
                    </strong>{' '}
                    {batchSummary.uploadedCount} image
                    {batchSummary.uploadedCount === 1 ? '' : 's'} compressed to WebP and saved to
                    Supabase
                    {batchSummary.skippedCount > 0 ? `, ${batchSummary.skippedCount} skipped` : ''}
                    {batchSummary.failedCount > 0 ? `, ${batchSummary.failedCount} failed` : ''}.
                    {pendingUploadCount > 0 && (
                      <>
                        {' '}
                        Click <strong>Upload / Resume</strong> to process the remaining{' '}
                        {pendingUploadCount} images.
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="bulk-upload-list">
                {visibleRows.length === 0 ? (
                  <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--ink-muted)' }}>
                    No files match this filter.
                  </div>
                ) : (
                  visibleRows.map((row) => {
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
                    const effectiveChecked = Boolean(
                      row.included && Boolean(targetEntity) && !isLockedTarget && row.supported
                    );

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

                        <LazyFileThumb file={row.file} filename={row.filename} />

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
                                <span className="badge badge-custom">Already has image — skip</span>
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

                        <SearchableEntityPicker
                          rowKey={row.key}
                          filename={row.filename}
                          value={row.matchedEntityId}
                          targetEntity={targetEntity}
                          sortedEntities={sortedEntities}
                          disabled={isUploading || row.status === 'uploaded' || !row.supported}
                          needsAttention={isUnmatched}
                          isOpen={openPickerKey === row.key}
                          onToggleOpen={setOpenPickerKey}
                          onSelect={handleAssignEntity}
                        />

                        <button
                          type="button"
                          className="icon-btn"
                          disabled={isUploading}
                          onClick={() => handleRemoveRow(row.key)}
                          title="Remove file from list"
                          aria-label={`Remove ${row.filename}`}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {totalPages > 1 && (
                <div className="bulk-upload-pagination">
                  <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                    Showing {pageStart + 1}–{Math.min(pageStart + ROWS_PER_PAGE, filteredRows.length)}{' '}
                    of {filteredRows.length} (Page {safePage} of {totalPages})
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} />
                      Prev
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
            {rows.length === 0
              ? `Matching against ${entities.length} entities in "${book.title}".`
              : isUploading
                ? `Uploaded ${progress.succeeded} / ${progress.total} · ${progress.failed} failed · ${activeSkippedDisplay} skipped`
                : pendingUploadCount > 0
                  ? `${pendingUploadCount} image${pendingUploadCount === 1 ? '' : 's'} queued (max ${MAX_UPLOAD_CONCURRENCY} concurrent, WebP).`
                  : uploadedCount > 0
                    ? `${uploadedCount} image${uploadedCount === 1 ? '' : 's'} saved to Supabase.`
                    : 'Assign unmatched files or select more images to upload.'}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {isUploading ? (
              <>
                <button
                  type="button"
                  className={`btn ${isPaused ? 'btn-primary' : 'btn-secondary'}`}
                  disabled={isCancelling}
                  onClick={handleTogglePause}
                >
                  {isPaused ? <Play size={16} /> : <Pause size={16} />}
                  {isPaused ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={isCancelling}
                  onClick={handleCancelUpload}
                >
                  <StopCircle size={16} />
                  {isCancelling ? 'Cancelling…' : 'Cancel Upload'}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                {uploadedCount > 0 && pendingUploadCount === 0 ? 'Done' : 'Close'}
              </button>
            )}

            <button
              type="button"
              id="bulk-upload-confirm-btn"
              className="btn btn-primary"
              disabled={isUploading || isMatching || pendingUploadCount === 0}
              onClick={handleStartUpload}
            >
              {isUploading ? (
                <>
                  {isPaused ? <Pause size={16} /> : <Loader2 size={16} className="spin" />}
                  <span>
                    {isPaused
                      ? `Paused (${progress.succeeded} / ${progress.total})`
                      : `Uploaded ${progress.succeeded} / ${progress.total}`}
                  </span>
                </>
              ) : (
                <>
                  <Upload size={16} />
                  <span>
                    {uploadedCount > 0 || batchSummary?.cancelled
                      ? `Resume Upload (${pendingUploadCount})`
                      : `Upload Matched Images (${pendingUploadCount})`}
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
