import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker?url";

import {
  DndContext,
  DragOverlay,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import {
  A4_SIZE,
  uid,
  formatBytes,
  isPdfFile,
  isImageFile,
  parseRangeSpec,
  matchesRangeSpec,
  describeRangeSpec,
  downloadBlob,
  stripExtension,
  ensureExtension,
  normalizeRotation,
  renderImageThumbnail,
  imageFileToPngBytes,
  fitImageToPdfPoints
} from "./pdfUtils";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const DEVICE_MEMORY =
  typeof navigator !== "undefined" && navigator.deviceMemory ? navigator.deviceMemory : 8;
const SAVE_DATA =
  typeof navigator !== "undefined" && navigator.connection && navigator.connection.saveData;
const IS_LOW_END = DEVICE_MEMORY <= 4 || SAVE_DATA;

const THUMB_SCALE = IS_LOW_END ? 0.14 : 0.22;
const PREVIEW_SCALE = IS_LOW_END ? 1.0 : 1.4;
const JPEG_QUALITY = IS_LOW_END ? 0.55 : 0.72;
const YIELD_EVERY = IS_LOW_END ? 1 : 2;
const RENDER_BATCH_SIZE = IS_LOW_END ? 2 : 5;
const MAX_HISTORY = 30;
const DROP_PREFIX = "container:";

/* ---------------- Icons (minimal monochrome inline SVG) ---------------- */
const Icon = ({ children, className = "w-4 h-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {children}
  </svg>
);

const IconUpload = (p) => (
  <Icon {...p}>
    <path d="M12 15V4M12 4 8 8M12 4l4 4" />
    <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </Icon>
);
const IconPlus = (p) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
const IconTrash = (p) => (
  <Icon {...p}>
    <path d="M3 6h18" />
    <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6l-1 13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </Icon>
);
const IconRestore = (p) => (
  <Icon {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </Icon>
);
const IconRotate = (p) => (
  <Icon {...p}>
    <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
    <path d="M21 3v5h-5" />
  </Icon>
);
const IconEye = (p) => (
  <Icon {...p}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="2.75" />
  </Icon>
);
const IconCopy = (p) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" rx="1.5" />
    <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h9.5A1.5 1.5 0 0 1 15 4v1" />
  </Icon>
);
const IconUndo = (p) => (
  <Icon {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Icon>
);
const IconRedo = (p) => (
  <Icon {...p}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Icon>
);
const IconArrowUp = (p) => (
  <Icon {...p}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Icon>
);
const IconArrowDown = (p) => (
  <Icon {...p}>
    <path d="M12 5v14M18 13l-6 6-6-6" />
  </Icon>
);
const IconChevronLeft = (p) => (
  <Icon {...p}>
    <path d="m15 18-6-6 6-6" />
  </Icon>
);
const IconChevronRight = (p) => (
  <Icon {...p}>
    <path d="m9 18 6-6-6-6" />
  </Icon>
);
const IconClose = (p) => (
  <Icon {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Icon>
);
const IconChevron = (p) => (
  <Icon {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);
const IconAlert = (p) => (
  <Icon {...p}>
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9v4M12 17h.01" />
  </Icon>
);
const IconDownload = (p) => (
  <Icon {...p}>
    <path d="M12 4v11M12 15l-4-4M12 15l4-4" />
    <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />
  </Icon>
);
const IconGrip = (p) => (
  <Icon {...p}>
    <circle cx="9" cy="6" r="1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="6" r="1" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="9" cy="18" r="1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="18" r="1" fill="currentColor" stroke="none" />
  </Icon>
);
const IconSpinner = ({ className = "w-3.5 h-3.5" }) => (
  <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.2" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

const EXPORT_MODES = [
  {
    id: "zip",
    label: "ZIP archive",
    description: "Bundle each edited file inside one zip."
  },
  {
    id: "single",
    label: "Individual PDFs",
    description: "Download each document separately."
  },
  {
    id: "merge",
    label: "Merge into one",
    description: "Combine kept pages in document order."
  }
];

/* ---------------- Shared Page Visual (used by card + DragOverlay) ---------------- */
function PageSheetVisual({ page, compact = false }) {
  if (page.kind === "blank") {
    return (
      <div
        className={`w-full aspect-[3/4] flex flex-col items-center justify-center rounded-[4px] border border-dashed ${
          page.deleted
            ? "border-rose-300 dark:border-rose-900/70 bg-zinc-100 dark:bg-zinc-950 opacity-45"
            : "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
        }`}
      >
        <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          Blank
        </span>
      </div>
    );
  }

  return (
    <div
      className={`w-full aspect-[3/4] flex items-center justify-center rounded-[4px] border overflow-hidden transition-opacity duration-150 ${
        page.deleted
          ? "border-rose-200/80 dark:border-rose-900/60 bg-zinc-100 dark:bg-zinc-950 opacity-40 grayscale"
          : "border-zinc-200/80 dark:border-zinc-700/70 bg-white dark:bg-zinc-950"
      } ${compact ? "shadow-lg" : ""}`}
    >
      <img
        src={page.img}
        alt={page.sourceName ? `${page.sourceName} page ${page.pageNo}` : `Page ${page.pageNo}`}
        className="max-w-full max-h-full object-contain transition-transform duration-150 select-none"
        style={{ transform: `rotate(${page.rotation}deg)` }}
        draggable={false}
        loading="lazy"
      />
    </div>
  );
}

/* ---------------- Sortable Page Thumbnail ---------------- */
function SortablePageBase({
  fileId,
  page,
  position,
  onToggleDelete,
  onRotate,
  onDuplicate,
  onPreview
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging
  } = useSortable({ id: page.id, data: { fileId } });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    contentVisibility: isDragging ? "visible" : "auto",
    containIntrinsicSize: "140px 186px"
  };

  const originTitle =
    page.kind === "blank"
      ? "Inserted blank page"
      : page.kind === "image"
      ? `Image: ${page.sourceName}`
      : `${page.sourceName} — Original page ${page.pageNo}`;

  return (
    <div
      ref={setNodeRef}
      style={style}
      title={originTitle}
      className={`group relative flex flex-col rounded-md border transition-colors duration-150 ${
        isDragging
          ? "opacity-35 border-dashed border-blue-600 bg-blue-50/40 dark:bg-blue-950/20"
          : page.deleted
          ? "border-rose-300/80 dark:border-rose-900/70 bg-rose-50/40 dark:bg-rose-950/15"
          : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-600"
      }`}
    >
      {/* Thumbnail drag surface */}
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        className="relative cursor-grab active:cursor-grabbing touch-none p-2 pb-1.5 flex items-center justify-center"
      >
        <span
          className="absolute top-1.5 left-1.5 z-10 text-zinc-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none"
          aria-hidden="true"
        >
          <IconGrip className="w-3.5 h-3.5" />
        </span>

        <PageSheetVisual page={page} />

        {page.deleted && (
          <span className="absolute inset-x-2 top-1/2 -translate-y-1/2 text-center pointer-events-none">
            <span className="inline-block px-1.5 py-0.5 rounded-[4px] bg-rose-600 text-white text-[10px] font-medium tracking-wide uppercase">
              Removed
            </span>
          </span>
        )}
      </div>

      {/* Delete / Restore corner toggle */}
      <button
        type="button"
        onClick={() => onToggleDelete(fileId, page.id)}
        aria-label={page.deleted ? `Restore page ${position}` : `Remove page ${position}`}
        title={page.deleted ? "Restore page" : "Remove page"}
        className={`absolute top-1.5 right-1.5 z-10 w-6 h-6 flex items-center justify-center rounded-[4px] border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:scale-[0.95] cursor-pointer ${
          page.deleted
            ? "bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700"
            : "bg-white/95 dark:bg-zinc-900/95 border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:bg-rose-600 hover:border-rose-600 hover:text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        }`}
      >
        {page.deleted ? <IconRestore className="w-3 h-3" /> : <IconClose className="w-3 h-3" />}
      </button>

      {/* Card footer: position meta + quick actions */}
      <div className="flex items-center justify-between gap-0.5 px-1.5 py-1 border-t border-zinc-100 dark:border-zinc-800/80">
        <div className="flex items-center gap-1 min-w-0 pl-0.5">
          <span
            className={`font-mono text-[11px] tabular-nums ${
              page.deleted
                ? "text-rose-600 dark:text-rose-400 line-through"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            {position}
          </span>
          {page.rotation > 0 && !page.deleted && (
            <span className="font-mono text-[9px] text-blue-600 dark:text-blue-400 tabular-nums">
              {page.rotation}&deg;
            </span>
          )}
        </div>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onDuplicate(fileId, page.id)}
            title="Duplicate page"
            aria-label={`Duplicate page ${position}`}
            className="w-5 h-5 inline-flex items-center justify-center rounded-[4px] text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:scale-[0.95] cursor-pointer"
          >
            <IconCopy className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(fileId, page.id)}
            title="Rotate 90°"
            aria-label={`Rotate page ${position} 90 degrees`}
            className="w-5 h-5 inline-flex items-center justify-center rounded-[4px] text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:scale-[0.95] cursor-pointer"
          >
            <IconRotate className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onPreview(fileId, page.id)}
            title="Preview page"
            aria-label={`Preview page ${position}`}
            className="w-5 h-5 inline-flex items-center justify-center rounded-[4px] text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:scale-[0.95] cursor-pointer"
          >
            <IconEye className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
const SortablePage = memo(SortablePageBase);

/* ---------------- Per-file Panel ---------------- */
function FilePanelBase({
  entry,
  orderIndex,
  totalFiles,
  pages,
  collapsed,
  isDropHighlight,
  onToggleCollapse,
  onMoveFile,
  onRemove,
  onToggleDelete,
  onRotate,
  onRotateAll,
  onDuplicate,
  onInsertBlank,
  onPreview,
  onSelectAll
}) {
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `${DROP_PREFIX}${entry.id}`
  });

  const total = pages.length;
  const deletedCount = pages.reduce((n, p) => (p.deleted ? n + 1 : n), 0);
  const keptCount = total - deletedCount;
  const pageIds = useMemo(() => pages.map((p) => p.id), [pages]);

  return (
    <section
      className={`rounded-lg border transition-colors duration-150 overflow-hidden bg-white dark:bg-[#111114] ${
        isDropHighlight || isOver
          ? "border-blue-600 ring-1 ring-blue-600/30"
          : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      {/* File header */}
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => onToggleCollapse(entry.id)}
          className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 cursor-pointer"
          aria-label={collapsed ? `Expand ${entry.name}` : `Collapse ${entry.name}`}
          aria-expanded={!collapsed}
        >
          <IconChevron className={`w-4 h-4 transition-transform duration-150 ${collapsed ? "-rotate-90" : ""}`} />
        </button>

        {totalFiles > 1 && (
          <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded-[4px] bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
            #{orderIndex + 1}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="text-sm font-medium tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
              {entry.name}
            </h3>
            {entry.kind === "image" && (
              <span className="text-[10px] font-mono uppercase px-1 py-0.5 rounded-[3px] border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 shrink-0">
                IMG
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5 truncate">
            {formatBytes(entry.size)}
            {` · ${total} page${total === 1 ? "" : "s"}`}
            {deletedCount > 0 && (
              <span className="text-rose-600 dark:text-rose-400">
                {` · ${deletedCount} removed (${keptCount} kept)`}
              </span>
            )}
          </p>
        </div>

        {entry.status === "loading" && (
          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
            <IconSpinner />
            {entry.numPages ? `${total}/${entry.numPages}` : "Reading"}
          </span>
        )}
        {entry.status === "error" && (
          <span
            className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0"
            title={entry.errorMsg}
          >
            <IconAlert className="w-3.5 h-3.5" /> Failed
          </span>
        )}

        {entry.status === "done" && (
          <div className="hidden md:flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onInsertBlank(entry.id)}
              title="Append blank page"
              className="h-7 px-2 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 cursor-pointer"
            >
              + Blank
            </button>
            {total > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onRotateAll(entry.id)}
                  title="Rotate all kept pages 90°"
                  className="h-7 px-2 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 cursor-pointer"
                >
                  Rotate all
                </button>
                <button
                  type="button"
                  onClick={() => onSelectAll(entry.id, false)}
                  disabled={deletedCount === 0}
                  className="h-7 px-2 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  Keep all
                </button>
                <button
                  type="button"
                  onClick={() => onSelectAll(entry.id, true)}
                  disabled={deletedCount === total}
                  className="h-7 px-2 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  Remove all
                </button>
              </>
            )}
          </div>
        )}

        {totalFiles > 1 && (
          <div className="flex items-center border-l border-zinc-200 dark:border-zinc-800 pl-1.5 ml-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onMoveFile(entry.id, -1)}
              disabled={orderIndex === 0}
              title="Move document up"
              aria-label={`Move ${entry.name} up`}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 cursor-pointer"
            >
              <IconArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMoveFile(entry.id, 1)}
              disabled={orderIndex === totalFiles - 1}
              title="Move document down"
              aria-label={`Move ${entry.name} down`}
              className="w-6 h-6 inline-flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 cursor-pointer"
            >
              <IconArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => onRemove(entry.id)}
          title="Remove document"
          aria-label={`Remove ${entry.name}`}
          className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 cursor-pointer"
        >
          <IconTrash className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* File body */}
      {!collapsed && (
        <div
          ref={setDropRef}
          className={entry.status === "error" ? "p-4" : "p-3.5 canvas-grid min-h-[120px]"}
        >
          {entry.status === "error" ? (
            <div className="flex items-start gap-2.5 text-sm text-rose-600 dark:text-rose-400">
              <IconAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {entry.errorMsg ||
                  "This file could not be read. It may be corrupted or password protected."}
              </p>
            </div>
          ) : (
            <SortableContext items={pageIds} strategy={rectSortingStrategy}>
              {total === 0 && entry.status === "done" ? (
                <div className="min-h-[108px] flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 text-center px-4 py-6">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No pages left in this document. Drag a page here or insert a blank page.
                  </p>
                  <button
                    type="button"
                    onClick={() => onInsertBlank(entry.id)}
                    className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 cursor-pointer"
                  >
                    + Insert blank page
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
                  {pages.map((p, idx) => (
                    <SortablePage
                      key={p.id}
                      fileId={entry.id}
                      page={p}
                      position={idx + 1}
                      onToggleDelete={onToggleDelete}
                      onRotate={onRotate}
                      onDuplicate={onDuplicate}
                      onPreview={onPreview}
                    />
                  ))}

                  {entry.status === "loading" &&
                    total === 0 &&
                    Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={`skeleton-${idx}`}
                        className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 space-y-2 animate-pulse"
                      >
                        <div className="w-full aspect-[3/4] rounded-[4px] bg-zinc-200/80 dark:bg-zinc-800" />
                        <div className="flex items-center justify-between pt-0.5">
                          <div className="h-3 w-6 rounded bg-zinc-200/80 dark:bg-zinc-800" />
                          <div className="h-3 w-12 rounded bg-zinc-200/80 dark:bg-zinc-800" />
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </SortableContext>
          )}
        </div>
      )}
    </section>
  );
}
const FilePanel = memo(FilePanelBase);

/* ---------------- Helper to find which file currently holds a page id ---------------- */
function findFileIdByPageId(map, pageId) {
  for (const fileId in map) {
    if (map[fileId].some((p) => p.id === pageId)) return fileId;
  }
  return null;
}

/* ---------------- MAIN WORKSPACE ---------------- */
export default function PdfPageOrganizerFinal({ onFileChange }) {
  const [fileEntries, setFileEntries] = useState([]);
  const [pagesByFile, setPagesByFile] = useState({});
  const [collapsedFiles, setCollapsedFiles] = useState(() => new Set());
  const [deleteInput, setDeleteInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [downloadMode, setDownloadMode] = useState("zip");
  const [customFilename, setCustomFilename] = useState("");
  const [filenameSuffix, setFilenameSuffix] = useState("-edited");
  const [toasts, setToasts] = useState([]);
  const [previewRef, setPreviewRef] = useState(null); // { fileId, pageId }
  const [previewHiRes, setPreviewHiRes] = useState(null); // { pageId, url }
  const [previewLoading, setPreviewLoading] = useState(false);
  const [activeDragPage, setActiveDragPage] = useState(null); // { page, fileId }
  const [dragTargetFileId, setDragTargetFileId] = useState(null);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const fileEntriesRef = useRef(fileEntries);
  const pagesByFileRef = useRef(pagesByFile);
  const sourceFilesRef = useRef(new Map()); // sourceFileId -> File (never cleared on cross-file drag)
  const startedRef = useRef(new Set());
  const cancelledRef = useRef(new Set());
  const toastIdRef = useRef(0);
  const fileInputRef = useRef(null);
  const addMoreInputRef = useRef(null);
  const pastRef = useRef([]);
  const futureRef = useRef([]);
  const dragSnapshotRef = useRef(null);
  const allBlobUrlsRef = useRef(new Set());

  useEffect(() => {
    fileEntriesRef.current = fileEntries;
  }, [fileEntries]);

  useEffect(() => {
    pagesByFileRef.current = pagesByFile;
  }, [pagesByFile]);

  useEffect(() => {
    onFileChange?.(fileEntries.length > 0);
  }, [fileEntries.length, onFileChange]);

  /* Revoke every allocated blob URL when the component unmounts. */
  useEffect(() => {
    const urls = allBlobUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /* ---------- Toasts ---------- */
  const showToast = useCallback((message, type = "info") => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  }, []);

  /* ---------- Undo / Redo helpers ---------- */
  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: pastRef.current.length > 0,
      canRedo: futureRef.current.length > 0
    });
  }, []);

  const captureSnapshot = useCallback(() => {
    const pagesCopy = {};
    for (const fileId in pagesByFileRef.current) {
      pagesCopy[fileId] = pagesByFileRef.current[fileId].map((p) => ({ ...p }));
    }
    return {
      fileOrder: fileEntriesRef.current.map((e) => e.id),
      pagesByFile: pagesCopy
    };
  }, []);

  const pushHistory = useCallback(
    (snapshot) => {
      pastRef.current.push(snapshot);
      if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
      futureRef.current = [];
      syncHistoryMeta();
    },
    [syncHistoryMeta]
  );

  const applySnapshot = useCallback((snapshot) => {
    const byId = new Map(fileEntriesRef.current.map((e) => [e.id, e]));
    const reordered = [];
    for (const id of snapshot.fileOrder) {
      if (byId.has(id)) {
        reordered.push(byId.get(id));
        byId.delete(id);
      }
    }
    // Keep any newly added files that weren't in the snapshot at the end
    byId.forEach((entry) => reordered.push(entry));
    setFileEntries(reordered);

    setPagesByFile((curr) => {
      const next = {};
      for (const entry of reordered) {
        if (entry.id in snapshot.pagesByFile) {
          next[entry.id] = snapshot.pagesByFile[entry.id];
        } else {
          next[entry.id] = curr[entry.id] || [];
        }
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (!pastRef.current.length) return;
    const prev = pastRef.current.pop();
    futureRef.current.push(captureSnapshot());
    applySnapshot(prev);
    syncHistoryMeta();
    showToast("Undone", "info");
  }, [applySnapshot, captureSnapshot, showToast, syncHistoryMeta]);

  const handleRedo = useCallback(() => {
    if (!futureRef.current.length) return;
    const next = futureRef.current.pop();
    pastRef.current.push(captureSnapshot());
    applySnapshot(next);
    syncHistoryMeta();
    showToast("Redone", "info");
  }, [applySnapshot, captureSnapshot, showToast, syncHistoryMeta]);

  /* Global Undo / Redo keyboard shortcuts */
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  /* ---------- Upload PDFs & Images ---------- */
  const handleFiles = useCallback(
    (list) => {
      if (!list || !list.length) return;
      const incoming = Array.from(list).filter((f) => isPdfFile(f) || isImageFile(f));
      if (!incoming.length) {
        showToast("Supported formats: PDF, JPG, PNG, WebP", "error");
        return;
      }

      const seenKeys = new Set(fileEntriesRef.current.map((e) => `${e.name}-${e.size}`));
      const additions = [];
      for (const f of incoming) {
        const key = `${f.name}-${f.size}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const id = uid();
        sourceFilesRef.current.set(id, f);
        additions.push({
          id,
          file: f,
          kind: isPdfFile(f) ? "pdf" : "image",
          name: f.name,
          size: f.size,
          status: "idle",
          numPages: isPdfFile(f) ? null : 1,
          errorMsg: null
        });
      }

      if (!additions.length) {
        showToast("Those file(s) are already in the workspace", "info");
        return;
      }

      setFileEntries((prev) => [...prev, ...additions]);
    },
    [showToast]
  );

  /* ---------- Per-file state helpers ---------- */
  const updateEntry = useCallback((id, patch) => {
    setFileEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  const appendPages = useCallback((id, batch) => {
    if (!batch.length || cancelledRef.current.has(id)) {
      batch.forEach((p) => {
        if (p.img) {
          URL.revokeObjectURL(p.img);
          allBlobUrlsRef.current.delete(p.img);
        }
      });
      return;
    }
    setPagesByFile((prev) => {
      if (cancelledRef.current.has(id) || !(id in prev)) {
        return prev;
      }
      return {
        ...prev,
        [id]: [...prev[id], ...batch]
      };
    });
  }, []);

  /* ---------- Generate previews for newly added files ---------- */
  useEffect(() => {
    fileEntries.forEach((entry) => {
      if (startedRef.current.has(entry.id)) return;
      startedRef.current.add(entry.id);
      if (entry.kind === "image") {
        generateForImageEntry(entry);
      } else {
        generateForPdfEntry(entry);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileEntries]);

  async function generateForImageEntry(entry) {
    updateEntry(entry.id, { status: "loading" });
    setPagesByFile((prev) => ({ ...prev, [entry.id]: [] }));
    try {
      const { url, width, height } = await renderImageThumbnail(
        entry.file,
        IS_LOW_END ? 180 : 260,
        JPEG_QUALITY
      );
      if (cancelledRef.current.has(entry.id)) {
        URL.revokeObjectURL(url);
        return;
      }
      allBlobUrlsRef.current.add(url);
      appendPages(entry.id, [
        {
          id: uid(),
          kind: "image",
          sourceFileId: entry.id,
          sourceName: entry.name,
          pageNo: 1,
          img: url,
          imgWidth: width,
          imgHeight: height,
          deleted: false,
          rotation: 0
        }
      ]);
      updateEntry(entry.id, { status: "done", numPages: 1 });
    } catch {
      updateEntry(entry.id, {
        status: "error",
        errorMsg: "Could not read this image file."
      });
      showToast(`${entry.name}: failed to load`, "error");
    }
  }

  async function generateForPdfEntry(entry) {
    updateEntry(entry.id, { status: "loading" });
    setPagesByFile((prev) => ({ ...prev, [entry.id]: [] }));

    let pdf;
    try {
      const buffer = await entry.file.arrayBuffer();
      pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    } catch {
      updateEntry(entry.id, {
        status: "error",
        errorMsg: "Could not read this PDF. It may be corrupted or password protected."
      });
      showToast(`${entry.name}: failed to load`, "error");
      return;
    }

    if (cancelledRef.current.has(entry.id)) {
      try {
        pdf.destroy();
      } catch {
        /* noop */
      }
      return;
    }

    updateEntry(entry.id, { numPages: pdf.numPages });

    if (pdf.numPages > (IS_LOW_END ? 150 : 400)) {
      showToast(`${entry.name} has ${pdf.numPages} pages — rendering may take a moment`, "info");
    }

    const pendingBatch = [];
    const flushBatch = () => {
      if (!pendingBatch.length) return;
      const chunk = pendingBatch.splice(0, pendingBatch.length);
      appendPages(entry.id, chunk);
    };
    const discardBatch = () => {
      pendingBatch.forEach((p) => {
        if (p.img) {
          URL.revokeObjectURL(p.img);
          allBlobUrlsRef.current.delete(p.img);
        }
      });
      pendingBatch.length = 0;
    };

    for (let i = 1; i <= pdf.numPages; i++) {
      if (cancelledRef.current.has(entry.id)) {
        discardBatch();
        try {
          pdf.destroy();
        } catch {
          /* noop */
        }
        return;
      }

      const canvas = document.createElement("canvas");
      let page = null;
      try {
        page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: THUMB_SCALE });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext("2d", { alpha: false });

        await page.render({ canvasContext: ctx, viewport }).promise;
        if (cancelledRef.current.has(entry.id)) {
          discardBatch();
          try {
            pdf.destroy();
          } catch {
            /* noop */
          }
          return;
        }

        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
        );
        if (!blob) continue;

        if (cancelledRef.current.has(entry.id)) {
          discardBatch();
          try {
            pdf.destroy();
          } catch {
            /* noop */
          }
          return;
        }

        const url = URL.createObjectURL(blob);
        allBlobUrlsRef.current.add(url);
        pendingBatch.push({
          id: uid(),
          kind: "pdf",
          sourceFileId: entry.id,
          sourceName: entry.name,
          pageNo: i,
          img: url,
          deleted: false,
          rotation: 0
        });

        if (pendingBatch.length >= RENDER_BATCH_SIZE) flushBatch();
      } catch {
        // Skip a single broken page rather than aborting the whole file.
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        try {
          page?.cleanup();
        } catch {
          /* noop */
        }
      }

      if (i % YIELD_EVERY === 0) await new Promise((r) => requestAnimationFrame(r));
    }

    flushBatch();

    if (!cancelledRef.current.has(entry.id)) {
      updateEntry(entry.id, { status: "done" });
    }
    try {
      pdf.destroy();
    } catch {
      /* noop */
    }
  }

  /* ---------- Page actions (all undoable & keyed by unique page.id) ---------- */
  const toggleDelete = useCallback(
    (fileId, pageId) => {
      pushHistory(captureSnapshot());
      setPagesByFile((prev) => ({
        ...prev,
        [fileId]: (prev[fileId] || []).map((p) =>
          p.id === pageId ? { ...p, deleted: !p.deleted } : p
        )
      }));
    },
    [captureSnapshot, pushHistory]
  );

  const rotatePage = useCallback(
    (fileId, pageId) => {
      pushHistory(captureSnapshot());
      setPagesByFile((prev) => ({
        ...prev,
        [fileId]: (prev[fileId] || []).map((p) =>
          p.id === pageId ? { ...p, rotation: normalizeRotation(p.rotation + 90) } : p
        )
      }));
    },
    [captureSnapshot, pushHistory]
  );

  const rotateAllInFile = useCallback(
    (fileId) => {
      const list = pagesByFileRef.current[fileId] || [];
      if (!list.some((p) => !p.deleted)) return;
      pushHistory(captureSnapshot());
      setPagesByFile((prev) => ({
        ...prev,
        [fileId]: (prev[fileId] || []).map((p) =>
          p.deleted ? p : { ...p, rotation: normalizeRotation(p.rotation + 90) }
        )
      }));
      showToast("Rotated kept pages 90°", "info");
    },
    [captureSnapshot, pushHistory, showToast]
  );

  const duplicatePage = useCallback(
    (fileId, pageId) => {
      pushHistory(captureSnapshot());
      setPagesByFile((prev) => {
        const list = prev[fileId] || [];
        const idx = list.findIndex((p) => p.id === pageId);
        if (idx === -1) return prev;
        const clone = { ...list[idx], id: uid() };
        const next = [...list];
        next.splice(idx + 1, 0, clone);
        return { ...prev, [fileId]: next };
      });
      showToast("Page duplicated", "info");
    },
    [captureSnapshot, pushHistory, showToast]
  );

  const insertBlankPage = useCallback(
    (fileId) => {
      pushHistory(captureSnapshot());
      const blank = {
        id: uid(),
        kind: "blank",
        sourceFileId: null,
        sourceName: "Blank",
        pageNo: 0,
        img: null,
        deleted: false,
        rotation: 0
      };
      setPagesByFile((prev) => ({
        ...prev,
        [fileId]: [...(prev[fileId] || []), blank]
      }));
      showToast("Blank page added", "info");
    },
    [captureSnapshot, pushHistory, showToast]
  );

  const setAllDeleted = useCallback(
    (fileId, deleted) => {
      pushHistory(captureSnapshot());
      setPagesByFile((prev) => ({
        ...prev,
        [fileId]: (prev[fileId] || []).map((p) => ({ ...p, deleted }))
      }));
    },
    [captureSnapshot, pushHistory]
  );

  const restoreAllAcrossFiles = useCallback(() => {
    pushHistory(captureSnapshot());
    setPagesByFile((prev) => {
      const next = {};
      for (const fileId in prev) {
        next[fileId] = prev[fileId].map((p) => ({ ...p, deleted: false }));
      }
      return next;
    });
    showToast("Restored all removed pages", "info");
  }, [captureSnapshot, pushHistory, showToast]);

  const moveFile = useCallback(
    (fileId, direction) => {
      const idx = fileEntriesRef.current.findIndex((e) => e.id === fileId);
      const targetIdx = idx + direction;
      if (idx === -1 || targetIdx < 0 || targetIdx >= fileEntriesRef.current.length) return;
      pushHistory(captureSnapshot());
      setFileEntries((prev) => arrayMove(prev, idx, targetIdx));
    },
    [captureSnapshot, pushHistory]
  );

  /* ---------- Bulk delete by range (numbers, ranges, odd, even) ---------- */
  const parsedRangeSpec = useMemo(() => parseRangeSpec(deleteInput), [deleteInput]);
  const rangeHint = useMemo(() => describeRangeSpec(parsedRangeSpec), [parsedRangeSpec]);

  const applyBulkDeleteAll = useCallback(() => {
    if (parsedRangeSpec.empty) return;
    if (!parsedRangeSpec.valid) {
      showToast("Enter valid page numbers, ranges, odd, or even", "error");
      return;
    }
    pushHistory(captureSnapshot());
    setPagesByFile((prev) => {
      const updated = {};
      for (const fileId in prev) {
        updated[fileId] = prev[fileId].map((p, idx) => ({
          ...p,
          deleted: p.deleted || matchesRangeSpec(idx + 1, parsedRangeSpec)
        }));
      }
      return updated;
    });
    showToast(`Applied removal rule: ${deleteInput.trim()}`, "success");
    setDeleteInput("");
  }, [captureSnapshot, deleteInput, parsedRangeSpec, pushHistory, showToast]);

  /* ---------- Cross-file & intra-file Drag and Drop ---------- */
  const handleDragStart = useCallback((event) => {
    const pageId = event.active.id;
    const fileId = findFileIdByPageId(pagesByFileRef.current, pageId);
    if (!fileId) return;
    const page = (pagesByFileRef.current[fileId] || []).find((p) => p.id === pageId);
    if (!page) return;
    dragSnapshotRef.current = captureSnapshot();
    setActiveDragPage({ page, fileId });
    setDragTargetFileId(fileId);
  }, [captureSnapshot]);

  const handleDragOver = useCallback((event) => {
    const { active, over } = event;
    if (!over) {
      setDragTargetFileId(null);
      return;
    }

    const activeId = active.id;
    const overId = String(over.id);

    const sourceFileId = findFileIdByPageId(pagesByFileRef.current, activeId);
    if (!sourceFileId) return;

    const targetFileId = overId.startsWith(DROP_PREFIX)
      ? overId.slice(DROP_PREFIX.length)
      : findFileIdByPageId(pagesByFileRef.current, overId);

    if (!targetFileId) return;
    setDragTargetFileId(targetFileId);

    if (sourceFileId === targetFileId) return;

    setPagesByFile((prev) => {
      const srcList = prev[sourceFileId] || [];
      const dstList = prev[targetFileId] || [];
      const activeIdx = srcList.findIndex((p) => p.id === activeId);
      if (activeIdx === -1) return prev;

      const movedPage = srcList[activeIdx];
      const nextSrc = [...srcList.slice(0, activeIdx), ...srcList.slice(activeIdx + 1)];

      let insertIdx = dstList.length;
      if (!overId.startsWith(DROP_PREFIX)) {
        const overIdx = dstList.findIndex((p) => p.id === overId);
        if (overIdx !== -1) insertIdx = overIdx;
      }

      const nextDst = [...dstList.slice(0, insertIdx), movedPage, ...dstList.slice(insertIdx)];
      return {
        ...prev,
        [sourceFileId]: nextSrc,
        [targetFileId]: nextDst
      };
    });
  }, []);

  const handleDragEnd = useCallback(
    (event) => {
      const { active, over } = event;
      const snapshot = dragSnapshotRef.current;
      dragSnapshotRef.current = null;
      setActiveDragPage(null);
      setDragTargetFileId(null);

      if (!over) {
        // Reorder might still have moved cross-container during dragOver; record history if changed
        if (snapshot) {
          const changed = JSON.stringify(
            Object.entries(snapshot.pagesByFile).map(([k, v]) => [k, v.map((p) => p.id)])
          ) !==
            JSON.stringify(
              Object.entries(pagesByFileRef.current).map(([k, v]) => [k, v.map((p) => p.id)])
            );
          if (changed) pushHistory(snapshot);
        }
        return;
      }

      const activeId = active.id;
      const overId = String(over.id);
      const currentFileId = findFileIdByPageId(pagesByFileRef.current, activeId);
      const overFileId = overId.startsWith(DROP_PREFIX)
        ? overId.slice(DROP_PREFIX.length)
        : findFileIdByPageId(pagesByFileRef.current, overId);

      if (currentFileId && overFileId === currentFileId && activeId !== overId && !overId.startsWith(DROP_PREFIX)) {
        setPagesByFile((prev) => {
          const list = prev[currentFileId] || [];
          const oldIdx = list.findIndex((p) => p.id === activeId);
          const newIdx = list.findIndex((p) => p.id === overId);
          if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return prev;
          return { ...prev, [currentFileId]: arrayMove(list, oldIdx, newIdx) };
        });
      }

      if (snapshot) {
        const beforeKey = JSON.stringify(
          Object.entries(snapshot.pagesByFile).map(([k, v]) => [k, v.map((p) => p.id)])
        );
        const after = { ...pagesByFileRef.current };
        if (currentFileId && overFileId === currentFileId && !overId.startsWith(DROP_PREFIX)) {
          const list = after[currentFileId] || [];
          const oldIdx = list.findIndex((p) => p.id === activeId);
          const newIdx = list.findIndex((p) => p.id === overId);
          if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
            after[currentFileId] = arrayMove(list, oldIdx, newIdx);
          }
        }
        const afterKey = JSON.stringify(
          Object.entries(after).map(([k, v]) => [k, v.map((p) => p.id)])
        );
        if (beforeKey !== afterKey) pushHistory(snapshot);
      }
    },
    [pushHistory]
  );

  const handleDragCancel = useCallback(() => {
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = null;
    setActiveDragPage(null);
    setDragTargetFileId(null);
    if (snapshot) applySnapshot(snapshot);
  }, [applySnapshot]);

  /* ---------- Preview modal (high-res on-demand + keyboard nav) ---------- */
  const handlePreview = useCallback((fileId, pageId) => {
    setPreviewRef({ fileId, pageId });
  }, []);

  const previewContext = useMemo(() => {
    if (!previewRef) return null;
    const list = pagesByFile[previewRef.fileId] || [];
    const index = list.findIndex((p) => p.id === previewRef.pageId);
    if (index === -1) return null;
    const fileEntry = fileEntries.find((e) => e.id === previewRef.fileId);
    return {
      fileId: previewRef.fileId,
      fileName: fileEntry?.name || "Document",
      page: list[index],
      index,
      total: list.length,
      prevId: index > 0 ? list[index - 1].id : null,
      nextId: index < list.length - 1 ? list[index + 1].id : null
    };
  }, [previewRef, pagesByFile, fileEntries]);

  /* Render active preview page at high resolution on demand */
  useEffect(() => {
    if (!previewContext) {
      setPreviewHiRes(null);
      setPreviewLoading(false);
      return;
    }

    const { page } = previewContext;
    if (page.kind === "blank") {
      setPreviewHiRes(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    let localUrl = null;
    setPreviewLoading(true);

    const run = async () => {
      try {
        const srcFile = sourceFilesRef.current.get(page.sourceFileId);
        if (!srcFile) return;

        if (page.kind === "image") {
          localUrl = URL.createObjectURL(srcFile);
          if (!cancelled) setPreviewHiRes({ pageId: page.id, url: localUrl });
          else URL.revokeObjectURL(localUrl);
          return;
        }

        const buffer = await srcFile.arrayBuffer();
        if (cancelled) return;
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        try {
          if (cancelled) return;
          const pdfPage = await pdf.getPage(page.pageNo);
          const viewport = pdfPage.getViewport({ scale: PREVIEW_SCALE });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          try {
            const ctx = canvas.getContext("2d", { alpha: false });
            await pdfPage.render({ canvasContext: ctx, viewport }).promise;
            if (cancelled) return;
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
            if (!blob || cancelled) return;
            localUrl = URL.createObjectURL(blob);
            setPreviewHiRes({ pageId: page.id, url: localUrl });
          } finally {
            canvas.width = 0;
            canvas.height = 0;
            try {
              pdfPage.cleanup();
            } catch {
              /* noop */
            }
          }
        } finally {
          try {
            pdf.destroy();
          } catch {
            /* noop */
          }
        }
      } catch {
        // Silently fall back to thumbnail if high-res render fails.
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };

    run();

    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [previewContext?.page.id, previewContext?.page.kind, previewContext?.page.sourceFileId, previewContext?.page.pageNo]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Keyboard shortcuts while preview modal is open */
  useEffect(() => {
    if (!previewContext) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setPreviewRef(null);
      } else if (e.key === "ArrowLeft" && previewContext.prevId) {
        e.preventDefault();
        setPreviewRef({ fileId: previewContext.fileId, pageId: previewContext.prevId });
      } else if (e.key === "ArrowRight" && previewContext.nextId) {
        e.preventDefault();
        setPreviewRef({ fileId: previewContext.fileId, pageId: previewContext.nextId });
      } else if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey) {
        rotatePage(previewContext.fileId, previewContext.page.id);
      } else if (
        (e.key.toLowerCase() === "d" || e.key === "Delete" || e.key === "Backspace") &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        toggleDelete(previewContext.fileId, previewContext.page.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewContext, rotatePage, toggleDelete]);

  /* ---------- Remove a single file (safe ref-checked URL revoke) ---------- */
  const removeFile = useCallback((id) => {
    cancelledRef.current.add(id);
    startedRef.current.delete(id);

    const removedPages = pagesByFileRef.current[id] || [];

    setFileEntries((prev) => prev.filter((e) => e.id !== id));
    setPagesByFile((prev) => {
      const next = { ...prev };
      delete next[id];

      // Only revoke URLs that are no longer referenced by any remaining page (cross-file/duplicate safe)
      const stillUsed = new Set();
      for (const fid in next) {
        for (const p of next[fid]) {
          if (p.img) stillUsed.add(p.img);
        }
      }
      for (const p of removedPages) {
        if (p.img && !stillUsed.has(p.img)) {
          URL.revokeObjectURL(p.img);
          allBlobUrlsRef.current.delete(p.img);
        }
      }
      return next;
    });
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setPreviewRef((curr) => (curr?.fileId === id ? null : curr));
  }, []);

  const toggleCollapse = useCallback((id) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  /* ---------- Export (supports PDF pages, Images, Blank pages, & cross-file moves) ---------- */
  const defaultOutputName = useMemo(() => {
    const first = fileEntries[0] ? stripExtension(fileEntries[0].name) : "document";
    return downloadMode === "merge" ? `${first}-merged.pdf` : `${first}-edited.zip`;
  }, [fileEntries, downloadMode]);

  const processPDFs = async () => {
    const validEntries = fileEntries.filter((f) => f.status === "done");
    if (!validEntries.length) {
      showToast("No pages available to export yet", "error");
      return;
    }

    setLoading(true);
    setExportProgress(0);

    try {
      const { PDFDocument, degrees } = await import("pdf-lib");
      const pdfCache = new Map(); // sourceFileId -> PDFDocument

      const getLoadedPdf = async (sourceFileId) => {
        if (pdfCache.has(sourceFileId)) return pdfCache.get(sourceFileId);
        const file = sourceFilesRef.current.get(sourceFileId);
        if (!file) throw new Error("Source PDF missing");
        const bytes = await file.arrayBuffer();
        const doc = await PDFDocument.load(bytes);
        pdfCache.set(sourceFileId, doc);
        return doc;
      };

      const appendKeptPagesToDoc = async (targetDoc, keptPages) => {
        // Group PDF pages by sourceFileId so pdf-lib copyPages deduplicates shared fonts/images
        const copiedByPageId = new Map();
        const bySource = new Map();
        for (const p of keptPages) {
          if (p.kind !== "pdf") continue;
          if (!bySource.has(p.sourceFileId)) bySource.set(p.sourceFileId, []);
          bySource.get(p.sourceFileId).push(p);
        }

        let referenceSize = A4_SIZE;

        for (const [sourceFileId, srcPages] of bySource.entries()) {
          const srcDoc = await getLoadedPdf(sourceFileId);
          const copied = await targetDoc.copyPages(
            srcDoc,
            srcPages.map((p) => p.pageNo - 1)
          );
          srcPages.forEach((p, idx) => {
            copiedByPageId.set(p.id, copied[idx]);
          });
          if (copied[0]) {
            const sz = copied[0].getSize();
            referenceSize = [sz.width, sz.height];
          }
        }

        // Cache embedded images per sourceFileId within this targetDoc
        const embeddedImages = new Map();

        for (const p of keptPages) {
          if (p.kind === "pdf") {
            const copied = copiedByPageId.get(p.id);
            if (!copied) continue;
            if (p.rotation) {
              const current = copied.getRotation().angle || 0;
              copied.setRotation(degrees(normalizeRotation(current + p.rotation)));
            }
            const sz = copied.getSize();
            referenceSize = [sz.width, sz.height];
            targetDoc.addPage(copied);
          } else if (p.kind === "image") {
            let embedded = embeddedImages.get(p.sourceFileId);
            if (!embedded) {
              const imgFile = sourceFilesRef.current.get(p.sourceFileId);
              if (!imgFile) continue;
              const lower = imgFile.name.toLowerCase();
              if (imgFile.type === "image/jpeg" || /\.jpe?g$/.test(lower)) {
                embedded = await targetDoc.embedJpg(await imgFile.arrayBuffer());
              } else if (imgFile.type === "image/png" || /\.png$/.test(lower)) {
                embedded = await targetDoc.embedPng(await imgFile.arrayBuffer());
              } else {
                const pngBytes = await imageFileToPngBytes(imgFile);
                embedded = await targetDoc.embedPng(pngBytes);
              }
              embeddedImages.set(p.sourceFileId, embedded);
            }
            const [w, h] = fitImageToPdfPoints(embedded.width, embedded.height);
            const newPage = targetDoc.addPage([w, h]);
            newPage.drawImage(embedded, { x: 0, y: 0, width: w, height: h });
            if (p.rotation) newPage.setRotation(degrees(normalizeRotation(p.rotation)));
            referenceSize = [w, h];
          } else if (p.kind === "blank") {
            const blankPage = targetDoc.addPage(referenceSize);
            if (p.rotation) blankPage.setRotation(degrees(normalizeRotation(p.rotation)));
          }
        }
      };

      if (downloadMode === "merge") {
        const merged = await PDFDocument.create();
        const allKept = validEntries.flatMap((entry) =>
          (pagesByFileRef.current[entry.id] || []).filter((p) => !p.deleted)
        );
        if (!allKept.length) {
          showToast("Every page was removed — nothing to export", "error");
        } else {
          setExportProgress(25);
          await appendKeptPagesToDoc(merged, allKept);
          setExportProgress(85);
          const bytes = await merged.save();
          const outName = ensureExtension(customFilename || defaultOutputName, ".pdf");
          downloadBlob(bytes, "application/pdf", outName);
          setExportProgress(100);
          showToast(`Downloaded ${outName}`, "success");
        }
      } else {
        const zip = downloadMode === "zip" ? new (await import("jszip")).default() : null;
        let done = 0;
        let anyOutput = false;
        const usedNames = new Set();

        const getUniqueName = (base, ext) => {
          let candidate = `${base}${ext}`;
          let counter = 2;
          while (usedNames.has(candidate.toLowerCase())) {
            candidate = `${base}-${counter}${ext}`;
            counter += 1;
          }
          usedNames.add(candidate.toLowerCase());
          return candidate;
        };

        for (const entry of validEntries) {
          const keptPages = (pagesByFileRef.current[entry.id] || []).filter((p) => !p.deleted);
          if (!keptPages.length) {
            showToast(`${entry.name}: no kept pages, skipped`, "info");
          } else {
            try {
              const newDoc = await PDFDocument.create();
              await appendKeptPagesToDoc(newDoc, keptPages);
              anyOutput = true;
              const outBytes = await newDoc.save();
              const baseName = stripExtension(entry.name);
              const suffix = filenameSuffix.trim();
              const fileName = getUniqueName(`${baseName}${suffix}`, ".pdf");

              if (downloadMode === "single") {
                downloadBlob(outBytes, "application/pdf", fileName);
              } else {
                zip.file(fileName, outBytes);
              }
            } catch {
              showToast(`Skipped ${entry.name}: could not process`, "error");
            }
          }
          done += 1;
          setExportProgress(Math.round((done / validEntries.length) * 100));
        }

        if (downloadMode === "zip" && anyOutput) {
          const zipName = ensureExtension(customFilename || defaultOutputName, ".zip");
          const blob = await zip.generateAsync({ type: "blob" });
          downloadBlob(blob, "application/zip", zipName);
        }
        if (anyOutput) showToast("Export complete", "success");
      }
    } catch {
      showToast("Export failed — a source file may be encrypted or corrupted", "error");
    } finally {
      setLoading(false);
      setExportProgress(0);
    }
  };

  const handleReset = () => {
    fileEntries.forEach((e) => cancelledRef.current.add(e.id));
    allBlobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    allBlobUrlsRef.current.clear();
    sourceFilesRef.current.clear();
    startedRef.current = new Set();
    cancelledRef.current = new Set();
    pastRef.current = [];
    futureRef.current = [];
    syncHistoryMeta();
    setFileEntries([]);
    setPagesByFile({});
    setCollapsedFiles(new Set());
    setDeleteInput("");
    setCustomFilename("");
    setFilenameSuffix("-edited");
    setDragOver(false);
    setPreviewRef(null);
    setPreviewHiRes(null);
  };

  /* ---------- Derived stats ---------- */
  const stats = useMemo(() => {
    let totalPages = 0;
    let deleted = 0;
    fileEntries.forEach((e) => {
      const pages = pagesByFile[e.id] || [];
      totalPages += pages.length;
      deleted += pages.filter((p) => p.deleted).length;
    });
    return {
      files: fileEntries.length,
      totalPages,
      deleted,
      remaining: totalPages - deleted
    };
  }, [fileEntries, pagesByFile]);

  const anyLoading = fileEntries.some((e) => e.status === "loading");

  /* ---------- Workspace drop handlers (for adding more PDFs/images) ---------- */
  const handleWorkspaceDragOver = (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
    e.preventDefault();
    setDragOver(true);
  };

  const handleWorkspaceDragLeave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setDragOver(false);
  };

  const handleWorkspaceDrop = (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
    e.preventDefault();
    setDragOver(false);
    handleFiles(e.dataTransfer.files);
  };

  /* ---------- Empty state ---------- */
  if (fileEntries.length === 0) {
    return (
      <>
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`w-full rounded-lg border border-dashed transition-colors duration-150 px-6 py-16 sm:py-20 flex flex-col items-center justify-center text-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0a0a0c] ${
            dragOver
              ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/20"
              : "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] hover:border-zinc-400 dark:hover:border-zinc-600"
          }`}
        >
          <div className="w-10 h-10 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center text-zinc-700 dark:text-zinc-300 mb-4">
            <IconUpload className="w-4 h-4" />
          </div>

          <p className="text-base font-medium tracking-tight text-zinc-900 dark:text-zinc-100">
            Drop PDF or image files here to start
          </p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
            Drag one or multiple PDFs, JPGs, PNGs, or WebPs into this workspace, or browse from your device.
          </p>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            className="mt-5 h-9 px-4 inline-flex items-center gap-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#111114] active:scale-[0.98] cursor-pointer"
          >
            Select files
          </button>

          <p className="mt-4 text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
            PDF &middot; JPG &middot; PNG &middot; WebP &middot; Processed in browser memory
          </p>

          <input
            ref={fileInputRef}
            id="fileInput"
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        <ToastStack toasts={toasts} />
      </>
    );
  }

  /* ---------- Active preview image URL ---------- */
  const previewImageSrc =
    previewContext && previewHiRes?.pageId === previewContext.page.id
      ? previewHiRes.url
      : previewContext?.page.img;

  /* ---------- Studio Workspace ---------- */
  return (
    <div
      className={`flex flex-col gap-4 rounded-lg transition-colors duration-150 ${
        dragOver ? "ring-2 ring-blue-600 ring-offset-4 dark:ring-offset-[#0a0a0c]" : ""
      }`}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      {/* Compact workspace toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          <h1 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Workspace
          </h1>
          <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            /
          </span>
          <span className="font-mono tabular-nums">
            {stats.files} {stats.files === 1 ? "file" : "files"}
          </span>
          <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            &middot;
          </span>
          <span className="font-mono tabular-nums">
            {stats.totalPages} {stats.totalPages === 1 ? "page" : "pages"}
          </span>
          {stats.deleted > 0 && (
            <>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                &middot;
              </span>
              <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {stats.deleted} removed
              </span>
            </>
          )}
          <span className="hidden lg:inline text-zinc-400 dark:text-zinc-500 pl-2">
            Drag pages to reorder or move between files
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!historyMeta.canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="h-8 w-8 inline-flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 cursor-pointer"
            >
              <IconUndo className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
            <button
              type="button"
              onClick={handleRedo}
              disabled={!historyMeta.canRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="h-8 w-8 inline-flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 cursor-pointer"
            >
              <IconRedo className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => addMoreInputRef.current?.click()}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:scale-[0.98] cursor-pointer"
          >
            <IconPlus className="w-3.5 h-3.5" />
            Add files
          </button>
          <input
            ref={addMoreInputRef}
            id="fileInputMore"
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Main editor grid: Canvas + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Document panels sharing one cross-file DndContext */}
        <div className="lg:col-span-8 xl:col-span-9 flex flex-col gap-4">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            {fileEntries.map((entry, idx) => (
              <FilePanel
                key={entry.id}
                entry={entry}
                orderIndex={idx}
                totalFiles={fileEntries.length}
                pages={pagesByFile[entry.id] || []}
                collapsed={collapsedFiles.has(entry.id)}
                isDropHighlight={Boolean(activeDragPage) && dragTargetFileId === entry.id && activeDragPage.fileId !== entry.id}
                onToggleCollapse={toggleCollapse}
                onMoveFile={moveFile}
                onRemove={removeFile}
                onToggleDelete={toggleDelete}
                onRotate={rotatePage}
                onRotateAll={rotateAllInFile}
                onDuplicate={duplicatePage}
                onInsertBlank={insertBlankPage}
                onPreview={handlePreview}
                onSelectAll={setAllDeleted}
              />
            ))}

            <DragOverlay dropAnimation={{ duration: 140, easing: "ease-out" }}>
              {activeDragPage ? (
                <div className="w-28 p-2 rounded-md border border-blue-600 bg-white dark:bg-zinc-900 shadow-lg rotate-[1deg] opacity-95 pointer-events-none">
                  <PageSheetVisual page={activeDragPage.page} compact />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>

        {/* Sticky export inspector */}
        <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-[4.5rem] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] divide-y divide-zinc-200 dark:divide-zinc-800">
          {/* Summary counts */}
          <div className="grid grid-cols-3 divide-x divide-zinc-200 dark:divide-zinc-800">
            <div className="px-3 py-3">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Files
              </div>
              <div className="font-mono text-base font-medium tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                {stats.files}
              </div>
            </div>
            <div className="px-3 py-3">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Kept
              </div>
              <div className="font-mono text-base font-medium tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                {stats.remaining}
              </div>
            </div>
            <div className="px-3 py-3">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Removed
              </div>
              <div
                className={`font-mono text-base font-medium tabular-nums mt-0.5 ${
                  stats.deleted > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-zinc-900 dark:text-zinc-100"
                }`}
              >
                {stats.deleted}
              </div>
            </div>
          </div>

          {/* Bulk delete */}
          <div className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="bulk-delete-input"
                className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
              >
                Remove pages
              </label>
              {stats.deleted > 0 && (
                <button
                  type="button"
                  onClick={restoreAllAcrossFiles}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Restore all
                </button>
              )}
            </div>
            <div className="flex gap-1.5">
              <input
                id="bulk-delete-input"
                placeholder="1, 3-5, odd, even"
                className="min-w-0 flex-1 h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 font-mono px-2.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:border-blue-600 transition-colors duration-150"
                value={deleteInput}
                onChange={(e) => setDeleteInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyBulkDeleteAll()}
              />
              <button
                type="button"
                onClick={applyBulkDeleteAll}
                disabled={parsedRangeSpec.empty || !parsedRangeSpec.valid}
                className="shrink-0 h-8 px-3 rounded-md text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-white transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none active:scale-[0.98] cursor-pointer"
              >
                Apply
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal">
              {rangeHint ? (
                <span className={parsedRangeSpec.valid ? "font-mono tabular-nums" : "text-rose-600 dark:text-rose-400"}>
                  {rangeHint}
                </span>
              ) : (
                "Supports numbers, ranges, odd, and even."
              )}
            </p>
          </div>

          {/* Export format */}
          <div className="p-4 space-y-2">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Output format
            </span>
            <div role="radiogroup" aria-label="Output format" className="space-y-1.5">
              {EXPORT_MODES.map((mode) => {
                const active = downloadMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDownloadMode(mode.id)}
                    className={`w-full text-left px-3 py-2 rounded-md border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer flex items-start gap-2.5 ${
                      active
                        ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/25"
                        : "border-zinc-200 dark:border-zinc-800 bg-transparent hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        active
                          ? "border-blue-600 bg-blue-600"
                          : "border-zinc-300 dark:border-zinc-600"
                      }`}
                    >
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-xs font-medium ${
                          active
                            ? "text-zinc-900 dark:text-zinc-100"
                            : "text-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        {mode.label}
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {mode.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Output filename */}
          <div className="p-4 space-y-1.5">
            <label
              htmlFor="output-filename-input"
              className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
            >
              {downloadMode === "single" ? "Filename suffix" : "Output filename"}
            </label>
            {downloadMode === "single" ? (
              <input
                id="output-filename-input"
                placeholder="-edited"
                value={filenameSuffix}
                onChange={(e) => setFilenameSuffix(e.target.value)}
                className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 font-mono px-2.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:border-blue-600 transition-colors duration-150"
              />
            ) : (
              <input
                id="output-filename-input"
                placeholder={defaultOutputName}
                value={customFilename}
                onChange={(e) => setCustomFilename(e.target.value)}
                className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 font-mono px-2.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:border-blue-600 transition-colors duration-150"
              />
            )}
          </div>

          {/* Primary export action */}
          <div className="p-4 space-y-2.5">
            <button
              type="button"
              onClick={processPDFs}
              disabled={loading || anyLoading || stats.remaining === 0}
              className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#111114] disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] cursor-pointer"
            >
              {loading ? (
                <>
                  <IconSpinner />
                  <span className="font-mono tabular-nums text-xs">
                    Exporting {exportProgress}%
                  </span>
                </>
              ) : anyLoading ? (
                <>
                  <IconSpinner />
                  <span>Reading files</span>
                </>
              ) : (
                <>
                  <IconDownload className="w-3.5 h-3.5" />
                  <span>
                    {downloadMode === "merge"
                      ? `Export merged (${stats.remaining})`
                      : `Export ${stats.files} ${stats.files === 1 ? "file" : "files"}`}
                  </span>
                </>
              )}
            </button>

            {loading && (
              <div className="w-full h-1 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleReset}
              disabled={loading}
              className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 dark:hover:border-rose-900/60 hover:bg-rose-50/60 dark:hover:bg-rose-950/20 transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
              Clear workspace
            </button>
          </div>
        </aside>
      </div>

      {/* High-resolution Preview Modal */}
      {previewContext && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewContext.fileName}, page ${previewContext.index + 1}`}
          className="fixed inset-0 z-50 bg-zinc-950/65 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setPreviewRef(null)}
        >
          <div
            className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="min-w-0">
                <p className="text-sm font-medium tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                  {previewContext.fileName}
                </p>
                <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5 flex items-center gap-2">
                  <span>
                    Page {previewContext.index + 1} of {previewContext.total}
                    {previewContext.page.kind === "pdf" &&
                      previewContext.page.pageNo !== previewContext.index + 1 &&
                      ` (src p.${previewContext.page.pageNo})`}
                    {previewContext.page.kind === "blank" && " · Blank"}
                    {previewContext.page.rotation > 0 && ` · ${previewContext.page.rotation}°`}
                    {previewContext.page.deleted && " · Removed"}
                  </span>
                  {previewLoading && <IconSpinner className="w-3 h-3 text-blue-600 dark:text-blue-400" />}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRef(null)}
                className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 shrink-0 cursor-pointer"
                aria-label="Close preview"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            {/* Canvas */}
            <div className="relative flex-1 overflow-auto p-6 canvas-grid flex items-center justify-center min-h-[320px]">
              {previewContext.prevId && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewRef({ fileId: previewContext.fileId, pageId: previewContext.prevId })
                  }
                  aria-label="Previous page"
                  className="hidden sm:inline-flex absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 cursor-pointer"
                >
                  <IconChevronLeft className="w-4 h-4" />
                </button>
              )}

              {previewContext.page.kind === "blank" ? (
                <div
                  className={`w-64 sm:w-80 aspect-[3/4] rounded-[4px] border border-dashed border-zinc-300 dark:border-zinc-700 bg-white flex items-center justify-center ${
                    previewContext.page.deleted ? "opacity-45" : ""
                  }`}
                >
                  <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Blank page
                  </span>
                </div>
              ) : (
                <img
                  src={previewImageSrc}
                  alt={`Page ${previewContext.index + 1} preview`}
                  className={`max-w-full max-h-[64vh] object-contain rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-white transition-transform duration-150 ${
                    previewContext.page.deleted ? "opacity-50 grayscale" : ""
                  }`}
                  style={{ transform: `rotate(${previewContext.page.rotation}deg)` }}
                />
              )}

              {previewContext.nextId && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewRef({ fileId: previewContext.fileId, pageId: previewContext.nextId })
                  }
                  aria-label="Next page"
                  className="hidden sm:inline-flex absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 cursor-pointer"
                >
                  <IconChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-zinc-200 dark:border-zinc-800">
              <span className="hidden sm:inline text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
                &larr; &rarr; nav &middot; R rotate &middot; D remove &middot; Esc close
              </span>
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => duplicatePage(previewContext.fileId, previewContext.page.id)}
                  className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 cursor-pointer"
                >
                  <IconCopy className="w-3.5 h-3.5" />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => rotatePage(previewContext.fileId, previewContext.page.id)}
                  className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 cursor-pointer"
                >
                  <IconRotate className="w-3.5 h-3.5" />
                  Rotate 90&deg;
                </button>
                <button
                  type="button"
                  onClick={() => toggleDelete(previewContext.fileId, previewContext.page.id)}
                  className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    previewContext.page.deleted
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-rose-600 hover:bg-rose-700 text-white"
                  }`}
                >
                  {previewContext.page.deleted ? (
                    <>
                      <IconRestore className="w-3.5 h-3.5" />
                      Restore
                    </>
                  ) : (
                    <>
                      <IconTrash className="w-3.5 h-3.5" />
                      Remove
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ToastStack toasts={toasts} />
    </div>
  );
}

/* ---------------- Toast Notifications ---------------- */
function ToastStack({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs font-medium shadow-sm animate-fade-in"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              t.type === "error"
                ? "bg-rose-500"
                : t.type === "success"
                ? "bg-emerald-500"
                : "bg-blue-500"
            }`}
          />
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
