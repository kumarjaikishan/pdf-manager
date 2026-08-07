import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PDFDocument, degrees } from "pdf-lib";
import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker?url";

import {
  DndContext,
  closestCenter,
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

/* Low-end-device awareness: navigator.deviceMemory (GB, when the browser
   reports it) and Save-Data mode let us render smaller/lighter thumbnails
   on devices that need it, instead of using one fixed quality for everyone. */
const DEVICE_MEMORY =
  typeof navigator !== "undefined" && navigator.deviceMemory ? navigator.deviceMemory : 8;
const SAVE_DATA =
  typeof navigator !== "undefined" && navigator.connection && navigator.connection.saveData;
const IS_LOW_END = DEVICE_MEMORY <= 4 || SAVE_DATA;

/* Thumbnail render scale. Kept small on purpose: memory/CPU used by
   canvas rendering scales roughly with the square of this number, so a
   small bump here is expensive on low-end devices. 0.22 is a sweet spot
   between a crisp-enough thumbnail/preview and staying light; low-end
   devices drop further to 0.14. */
const THUMB_SCALE = IS_LOW_END ? 0.14 : 0.22;
const JPEG_QUALITY = IS_LOW_END ? 0.55 : 0.72;
const YIELD_EVERY = IS_LOW_END ? 1 : 2; // yield to the main thread more often on weak devices
const MAX_RANGE_SPAN = 5000; // guard against someone typing "1-9999999"

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseRanges(input) {
  const set = new Set();
  input
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((tok) => {
      if (tok.includes("-")) {
        const parts = tok.split("-").map((s) => parseInt(s.trim(), 10));
        if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
          let [a, b] = parts;
          if (a > b) [a, b] = [b, a];
          const span = Math.min(b, a + MAX_RANGE_SPAN);
          for (let i = a; i <= span; i++) set.add(i);
        }
      } else {
        const n = parseInt(tok, 10);
        if (!Number.isNaN(n) && n > 0) set.add(n);
      }
    });
  return set;
}

function downloadBlob(data, mime, filename) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- Icons (inline SVG, no extra dependency) ---------------- */
const Icon = ({ children, className = "w-4 h-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {children}
  </svg>
);
const IconUpload = (p) => <Icon {...p}><path d="M12 16V4M12 4l-4 4M12 4l4 4" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></Icon>;
const IconTrash = (p) => <Icon {...p}><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></Icon>;
const IconRestore = (p) => <Icon {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Icon>;
const IconRotate = (p) => <Icon {...p}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></Icon>;
const IconEye = (p) => <Icon {...p}><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" /><circle cx="12" cy="12" r="3" /></Icon>;
const IconClose = (p) => <Icon {...p}><path d="M18 6 6 18M6 6l12 12" /></Icon>;
const IconSun = (p) => <Icon {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Icon>;
const IconMoon = (p) => <Icon {...p}><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" /></Icon>;
const IconChevron = (p) => <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>;
const IconAlert = (p) => <Icon {...p}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></Icon>;
const IconSpinner = ({ className = "w-4 h-4" }) => (
  <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
    <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

/* ---------------- Sortable Page thumbnail ---------------- */
function SortablePageBase({ page, onToggleDelete, onRotate, onPreview }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition } =
    useSortable({ id: page.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition
  };

  return (
    <div
      ref={setNodeRef}
      style={{ ...style, contentVisibility: "auto", containIntrinsicSize: "132px 168px" }}
      className={`group relative flex flex-col items-center p-2 rounded-xl border transition-all duration-200 shadow-sm hover:shadow-md ${
        page.deleted
          ? "opacity-50 grayscale bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-900/60"
          : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/70"
      }`}
    >
      {/* DRAG ACTIVATOR */}
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing touch-none w-24 h-28 sm:w-28 sm:h-32 flex items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800 overflow-hidden shadow-inner group-hover:border-blue-300 dark:group-hover:border-blue-800 transition"
      >
        <img
          src={page.img}
          alt={`Page ${page.pageNo}`}
          className="max-w-full max-h-full object-contain transition-transform duration-200 select-none drop-shadow-xs"
          style={{ transform: `rotate(${page.rotation}deg)` }}
          draggable={false}
          loading="lazy"
        />
      </div>

      {/* DELETE / RESTORE BADGE */}
      <button
        type="button"
        onClick={() => onToggleDelete(page.pageNo)}
        aria-label={page.deleted ? "Restore page" : "Delete page"}
        title={page.deleted ? "Restore page" : "Delete page"}
        className={`absolute top-1 right-1 z-10 w-6 h-6 flex items-center justify-center rounded-full text-white shadow-md cursor-pointer select-none transition-all duration-150 ease-out hover:scale-110 active:scale-95 focus:outline-none ${
          page.deleted
            ? "bg-emerald-500 hover:bg-emerald-600 focus:ring-2 focus:ring-emerald-400"
            : "bg-red-500 hover:bg-red-600 focus:ring-2 focus:ring-red-400"
        }`}
      >
        {page.deleted ? <IconRestore className="w-3.5 h-3.5" /> : <IconClose className="w-3.5 h-3.5" />}
      </button>

      {/* MINI TOOLBAR */}
      <div className="flex items-center gap-1 mt-2 bg-slate-100/80 dark:bg-slate-800/80 p-0.5 rounded-lg">
        <button
          type="button"
          onClick={() => onRotate(page.pageNo)}
          title="Rotate 90°"
          aria-label="Rotate page"
          className="p-1 rounded-md text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer"
        >
          <IconRotate className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onPreview(page)}
          title="Preview page"
          aria-label="Preview page"
          className="p-1 rounded-md text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer"
        >
          <IconEye className="w-3.5 h-3.5" />
        </button>
      </div>

      <span className="text-[10px] font-medium mt-1 text-slate-500 dark:text-slate-400 tabular-nums">
        Page {page.pageNo}
      </span>
    </div>
  );
}
// Memoized so re-rendering one page doesn't force a re-render of every sibling.
const SortablePage = memo(SortablePageBase);

/* ---------------- Per-file panel ---------------- */
function FilePanelBase({
  entry,
  pages,
  collapsed,
  sensors,
  onToggleCollapse,
  onRemove,
  onToggleDelete,
  onRotate,
  onPreview,
  onSelectAll,
  onDragEnd
}) {
  const total = pages.length;
  const deletedCount = pages.reduce((n, p) => (p.deleted ? n + 1 : n), 0);

  return (
    <div className="mb-4 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden bg-slate-50/50 dark:bg-slate-950/40 shadow-xs">
      {/* Header */}
      <div className="flex items-center gap-3 p-3.5 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0 transition"
          aria-label={collapsed ? "Expand file" : "Collapse file"}
        >
          <IconChevron className={`w-4 h-4 transition-transform ${collapsed ? "-rotate-90" : ""}`} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm md:text-base truncate text-slate-900 dark:text-slate-100">
            {entry.name}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            {formatBytes(entry.size)}
            {entry.numPages != null && ` \u00b7 ${entry.numPages} page${entry.numPages === 1 ? "" : "s"}`}
            {deletedCount > 0 && ` \u00b7 ${deletedCount} marked for removal`}
          </p>
        </div>

        {entry.status === "loading" && (
          <span className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 shrink-0">
            <IconSpinner className="w-3.5 h-3.5" />
            {entry.numPages ? `${total}/${entry.numPages}` : "reading\u2026"}
          </span>
        )}
        {entry.status === "error" && (
          <span className="flex items-center gap-1 text-xs text-red-600 dark:text-red-400 shrink-0" title={entry.errorMsg}>
            <IconAlert className="w-3.5 h-3.5" /> Failed
          </span>
        )}

        {entry.status === "done" && total > 0 && (
          <div className="hidden sm:flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSelectAll(true)}
              className="text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              Remove all
            </button>
            <button
              type="button"
              onClick={() => onSelectAll(false)}
              className="text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              Keep all
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onRemove}
          title="Remove this file"
          aria-label="Remove this file"
          className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition shrink-0"
        >
          <IconTrash className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="p-3">
          {entry.status === "error" && (
            <p className="text-sm text-red-600 dark:text-red-400 flex items-center gap-2 py-4 px-1">
              <IconAlert className="w-4 h-4 shrink-0" />
              {entry.errorMsg || "This file could not be read. It may be corrupted or password protected."}
            </p>
          )}

          {entry.status !== "error" && (
            <DndContext collisionDetection={closestCenter} sensors={sensors} onDragEnd={onDragEnd}>
              <SortableContext items={pages.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                <div className="flex min-h-24 p-1 flex-wrap gap-2 md:gap-3">
                  {pages.map((p) => (
                    <SortablePage
                      key={p.id}
                      page={p}
                      onToggleDelete={onToggleDelete}
                      onRotate={onRotate}
                      onPreview={onPreview}
                    />
                  ))}
                  {entry.status === "loading" && total === 0 && (
                    <div className="flex items-center gap-2 text-sm text-slate-400 py-6 px-2">
                      <IconSpinner className="w-4 h-4" /> Reading pages…
                    </div>
                  )}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      )}
    </div>
  );
}
// Memoized so editing one file never re-renders every other file's page grid.
const FilePanel = memo(FilePanelBase);

/* ---------------- MAIN ---------------- */
export default function PdfPageOrganizerFinal({ onFileChange }) {
  const [fileEntries, setFileEntries] = useState([]); // [{id,file,name,size,status,numPages,errorMsg}]
  const [pagesByFile, setPagesByFile] = useState({}); // { [id]: [{id,pageNo,img,deleted,rotation}] }
  
  useEffect(() => {
    onFileChange?.(fileEntries.length > 0);
  }, [fileEntries, onFileChange]);
  const [collapsedFiles, setCollapsedFiles] = useState(() => new Set());
  const [deleteInput, setDeleteInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [downloadMode, setDownloadMode] = useState("zip"); // zip | single | merge
  const [toasts, setToasts] = useState([]);
  const [previewPage, setPreviewPage] = useState(null);

  const pagesByFileRef = useRef(pagesByFile);
  const startedRef = useRef(new Set());
  const cancelledRef = useRef(new Set());
  const toastIdRef = useRef(0);

  useEffect(() => {
    pagesByFileRef.current = pagesByFile;
  }, [pagesByFile]);

  /* Revoke every blob URL still around when the component unmounts. */
  useEffect(() => {
    return () => {
      Object.values(pagesByFileRef.current).forEach((pages) =>
        pages.forEach((p) => URL.revokeObjectURL(p.img))
      );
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

  /* ---------- Upload (appends, does not wipe existing files) ---------- */
  const handleFiles = useCallback(
    (list) => {
      const incoming = Array.from(list).filter((f) => f.type === "application/pdf");
      if (!incoming.length) {
        if (list.length) showToast("Only PDF files are supported", "error");
        return;
      }
      setFileEntries((prev) => {
        const existingKeys = new Set(prev.map((e) => `${e.name}-${e.size}`));
        const additions = incoming
          .filter((f) => !existingKeys.has(`${f.name}-${f.size}`))
          .map((f) => ({
            id: uid(),
            file: f,
            name: f.name,
            size: f.size,
            status: "idle",
            numPages: null,
            errorMsg: null
          }));
        if (!additions.length) {
          showToast("Those file(s) are already added", "info");
          return prev;
        }
        return [...prev, ...additions];
      });
    },
    [showToast]
  );

  /* ---------- Per-file state helpers ---------- */
  const updateEntry = useCallback((id, patch) => {
    setFileEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }, []);

  const appendPage = useCallback((id, page) => {
    setPagesByFile((prev) => ({
      ...prev,
      [id]: [...(prev[id] || []), page]
    }));
  }, []);

  /* ---------- Generate previews for any file not started yet ---------- */
  useEffect(() => {
    fileEntries.forEach((entry) => {
      if (startedRef.current.has(entry.id)) return;
      startedRef.current.add(entry.id);
      generateForEntry(entry);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileEntries]);

  async function generateForEntry(entry) {
    updateEntry(entry.id, { status: "loading" });
    setPagesByFile((prev) => ({ ...prev, [entry.id]: [] }));

    let pdf;
    try {
      const buffer = await entry.file.arrayBuffer();
      pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    } catch (err) {
      updateEntry(entry.id, {
        status: "error",
        errorMsg: "Could not read this PDF. It may be corrupted or password protected."
      });
      showToast(`${entry.name}: failed to load`, "error");
      return;
    }

    if (cancelledRef.current.has(entry.id)) {
      try { pdf.destroy(); } catch { /* noop */ }
      return;
    }

    updateEntry(entry.id, { numPages: pdf.numPages });

    if (pdf.numPages > (IS_LOW_END ? 150 : 400)) {
      showToast(`${entry.name} has ${pdf.numPages} pages \u2014 this may take a while on this device`, "info");
    }

    for (let i = 1; i <= pdf.numPages; i++) {
      if (cancelledRef.current.has(entry.id)) {
        try { pdf.destroy(); } catch { /* noop */ }
        return;
      }
      try {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: THUMB_SCALE });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext("2d", { alpha: false });

        await page.render({ canvasContext: ctx, viewport }).promise;
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
        const url = URL.createObjectURL(blob);

        appendPage(entry.id, {
          id: `${entry.id}-p${i}`,
          pageNo: i,
          img: url,
          deleted: false,
          rotation: 0
        });

        page.cleanup();
      } catch {
        // Skip a single broken page rather than aborting the whole file.
      }

      // Yield to the main thread periodically so the UI stays responsive.
      if (i % YIELD_EVERY === 0) await new Promise((r) => requestAnimationFrame(r));
    }

    if (!cancelledRef.current.has(entry.id)) {
      updateEntry(entry.id, { status: "done" });
    }
    try { pdf.destroy(); } catch { /* noop */ }
  }

  /* ---------- Toggle delete ---------- */
  const toggleDelete = useCallback((fileId, pageNo) => {
    setPagesByFile((prev) => ({
      ...prev,
      [fileId]: (prev[fileId] || []).map((p) =>
        p.pageNo === pageNo ? { ...p, deleted: !p.deleted } : p
      )
    }));
  }, []);

  const setAllDeleted = useCallback((fileId, deleted) => {
    setPagesByFile((prev) => ({
      ...prev,
      [fileId]: (prev[fileId] || []).map((p) => ({ ...p, deleted }))
    }));
  }, []);

  const rotatePage = useCallback((fileId, pageNo) => {
    setPagesByFile((prev) => ({
      ...prev,
      [fileId]: (prev[fileId] || []).map((p) =>
        p.pageNo === pageNo ? { ...p, rotation: (p.rotation + 90) % 360 } : p
      )
    }));
  }, []);

  /* ---------- Bulk delete by range, applies across every loaded file ---------- */
  const applyBulkDeleteAll = useCallback(() => {
    if (!deleteInput.trim()) return;
    const toDelete = parseRanges(deleteInput);
    if (!toDelete.size) {
      showToast("Couldn't understand that page range", "error");
      return;
    }
    setPagesByFile((prev) => {
      const updated = {};
      for (const fileId in prev) {
        updated[fileId] = prev[fileId].map((p) => ({
          ...p,
          deleted: p.deleted || toDelete.has(p.pageNo)
        }));
      }
      return updated;
    });
    showToast(`Marked pages ${deleteInput.trim()} for removal in all files`, "success");
  }, [deleteInput, showToast]);

  /* ---------- Drag reorder ---------- */
  const onDragEnd = useCallback((fileId, event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setPagesByFile((prev) => {
      const pages = prev[fileId] || [];
      const oldIndex = pages.findIndex((p) => p.id === active.id);
      const newIndex = pages.findIndex((p) => p.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return { ...prev, [fileId]: arrayMove(pages, oldIndex, newIndex) };
    });
  }, []);

  /* ---------- Remove a single file ---------- */
  const removeFile = useCallback((id) => {
    cancelledRef.current.add(id);
    const pages = pagesByFileRef.current[id] || [];
    pages.forEach((p) => URL.revokeObjectURL(p.img));

    setFileEntries((prev) => prev.filter((e) => e.id !== id));
    setPagesByFile((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const toggleCollapse = useCallback((id) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  /* ---------- Export ---------- */
  const processPDFs = async () => {
    const validEntries = fileEntries.filter(
      (f) => f.status === "done" && (pagesByFileRef.current[f.id]?.length || 0) > 0
    );
    if (!validEntries.length) {
      showToast("No pages available to export yet", "error");
      return;
    }

    setLoading(true);
    setExportProgress(0);

    try {
      if (downloadMode === "merge") {
        const merged = await PDFDocument.create();
        let done = 0;
        for (const entry of validEntries) {
          try {
            const bytes = await entry.file.arrayBuffer();
            const srcDoc = await PDFDocument.load(bytes);
            const pages = pagesByFileRef.current[entry.id] || [];
            for (const p of pages) {
              if (p.deleted) continue;
              const [copied] = await merged.copyPages(srcDoc, [p.pageNo - 1]);
              if (p.rotation) {
                const current = copied.getRotation().angle || 0;
                copied.setRotation(degrees((current + p.rotation) % 360));
              }
              merged.addPage(copied);
            }
          } catch {
            showToast(`Skipped ${entry.name}: could not process`, "error");
          }
          done += 1;
          setExportProgress(Math.round((done / validEntries.length) * 100));
        }
        if (merged.getPageCount() === 0) {
          showToast("Every page was removed \u2014 nothing to export", "error");
        } else {
          const bytes = await merged.save();
          // Derive filename from first valid entry original name
          const baseFirstName = validEntries[0]?.name.replace(/\.[^/.]+$/, "") || "documents";
          const outName = `${baseFirstName}-merged.pdf`;
          downloadBlob(bytes, "application/pdf", outName);
          showToast("Merged PDF downloaded", "success");
        }
      } else {
        const zip = downloadMode === "zip" ? new JSZip() : null;
        let done = 0;
        let anyOutput = false;

        for (const entry of validEntries) {
          try {
            const bytesIn = await entry.file.arrayBuffer();
            const srcDoc = await PDFDocument.load(bytesIn);
            const newDoc = await PDFDocument.create();
            const pages = pagesByFileRef.current[entry.id] || [];

            for (const p of pages) {
              if (p.deleted) continue;
              const [copied] = await newDoc.copyPages(srcDoc, [p.pageNo - 1]);
              if (p.rotation) {
                const current = copied.getRotation().angle || 0;
                copied.setRotation(degrees((current + p.rotation) % 360));
              }
              newDoc.addPage(copied);
            }

            if (newDoc.getPageCount() === 0) {
              showToast(`${entry.name}: all pages removed, skipped`, "info");
            } else {
              anyOutput = true;
              const outBytes = await newDoc.save();
              const baseName = entry.name.replace(/\.[^/.]+$/, "");
              const ext = entry.name.match(/\.[^/.]+$/)?.[0] || ".pdf";
              
              if (downloadMode === "single") {
                const fileName = `${baseName}-single${ext}`;
                downloadBlob(outBytes, "application/pdf", fileName);
              } else {
                const fileName = `${baseName}-edited${ext}`;
                zip.file(fileName, outBytes);
              }
            }
          } catch {
            showToast(`Skipped ${entry.name}: could not process`, "error");
          }
          done += 1;
          setExportProgress(Math.round((done / validEntries.length) * 100));
        }

        if (downloadMode === "zip" && anyOutput) {
          const firstBaseName = validEntries[0]?.name.replace(/\.[^/.]+$/, "") || "processed-pdfs";
          const zipName = `${firstBaseName}-edited.zip`;
          const blob = await zip.generateAsync({ type: "blob" });
          downloadBlob(blob, "application/zip", zipName);
        }
        if (anyOutput) showToast("Export complete", "success");
      }
    } finally {
      setLoading(false);
      setExportProgress(0);
    }
  };

  const handleReset = () => {
    fileEntries.forEach((e) => cancelledRef.current.add(e.id));
    Object.values(pagesByFileRef.current).forEach((pages) =>
      pages.forEach((p) => URL.revokeObjectURL(p.img))
    );
    startedRef.current = new Set();
    cancelledRef.current = new Set();
    setFileEntries([]);
    setPagesByFile({});
    setCollapsedFiles(new Set());
    setDeleteInput("");
    setDragOver(false);
    setPreviewPage(null);
  };

  /* ---------- Stats ---------- */
  const stats = useMemo(() => {
    let totalPages = 0;
    let deleted = 0;
    fileEntries.forEach((e) => {
      const pages = pagesByFile[e.id] || [];
      totalPages += pages.length;
      deleted += pages.filter((p) => p.deleted).length;
    });
    return { files: fileEntries.length, totalPages, deleted, remaining: totalPages - deleted };
  }, [fileEntries, pagesByFile]);

  const anyLoading = fileEntries.some((e) => e.status === "loading");

  /* ---------- UI ---------- */
  return (
    <div className="rounded-xl mt-2 transition-colors">
      {/* Toolbar (always visible so theme toggle works even before any upload) */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 px-1">
        <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2 font-medium">
          {fileEntries.length > 0 && (
            <>
              <span className="px-3 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
                📄 {stats.files} {stats.files === 1 ? "file" : "files"}
              </span>
              <span className="px-3 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
                📑 {stats.totalPages} pages total
              </span>
              {stats.deleted > 0 && (
                <span className="px-3 py-1 rounded-full bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 shadow-xs font-semibold">
                  🗑️ {stats.deleted} for removal
                </span>
              )}
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {fileEntries.length > 0 && (
            <>
              <label
                htmlFor="fileInputMore"
                className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 shadow-xs cursor-pointer transition flex items-center gap-1.5"
              >
                <IconUpload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Add more PDFs
              </label>
              <input
                id="fileInputMore"
                type="file"
                multiple
                accept="application/pdf"
                hidden
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </>
          )}
        </div>
      </div>

      <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-5">
        {/* Drag & drop (empty state) */}
        {fileEntries.length < 1 && (
          <div className="lg:col-span-12 mt-2 flex flex-col items-center">
            <div
              className={`relative group w-full max-w-xl p-8 sm:p-12 rounded-3xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center gap-4 cursor-pointer text-center backdrop-blur-md shadow-xl ${
                dragOver
                  ? "bg-blue-500/10 border-blue-500 scale-[1.01] shadow-blue-500/10"
                  : "bg-white/80 dark:bg-slate-900/80 border-slate-300 dark:border-slate-700/80 hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-2xl hover:shadow-blue-500/5"
              }`}
              onClick={() => document.getElementById("fileInput").click()}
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
            >
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-500 via-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/30 group-hover:scale-110 transition-transform duration-300">
                <IconUpload className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-lg sm:text-xl font-bold text-slate-800 dark:text-slate-100">
                  Drop your PDF files here
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  or <span className="text-blue-600 dark:text-blue-400 font-semibold underline underline-offset-4 hover:text-blue-700">browse files from computer</span>
                </p>
              </div>

              {/* Badges / feature pills */}
              <div className="flex flex-wrap items-center justify-center gap-2 mt-2 pt-4 border-t border-slate-200/60 dark:border-slate-800">
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  ⚡ Instant drag & drop reorder
                </span>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  🔄 Page rotation & deletion
                </span>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  📦 ZIP or Merge output
                </span>
              </div>

              <input
                id="fileInput"
                type="file"
                multiple
                accept="application/pdf"
                hidden
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>
          </div>
        )}

        {/* LEFT: files & pages */}
        {fileEntries.length > 0 && (
          <div className="lg:col-span-7 xl:col-span-8 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-200/50 dark:shadow-none overflow-y-auto max-h-[75vh]">
            {fileEntries.map((entry) => (
              <FilePanel
                key={entry.id}
                entry={entry}
                pages={pagesByFile[entry.id] || []}
                collapsed={collapsedFiles.has(entry.id)}
                sensors={sensors}
                onToggleCollapse={() => toggleCollapse(entry.id)}
                onRemove={() => removeFile(entry.id)}
                onToggleDelete={(pageNo) => toggleDelete(entry.id, pageNo)}
                onRotate={(pageNo) => rotatePage(entry.id, pageNo)}
                onPreview={(page) => setPreviewPage({ ...page, fileName: entry.name })}
                onSelectAll={(deleted) => setAllDeleted(entry.id, deleted)}
                onDragEnd={(event) => onDragEnd(entry.id, event)}
              />
            ))}
          </div>
        )}

        {/* RIGHT: controls */}
        {fileEntries.length > 0 && (
          <div className="lg:col-span-5 xl:col-span-4 relative bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-200/50 dark:shadow-none space-y-5 h-fit lg:sticky lg:top-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Bulk Delete Pages
              </label>
              <div className="flex gap-1.5">
                <input
                  placeholder="e.g. 1,3,5-7"
                  className="w-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                  value={deleteInput}
                  onChange={(e) => setDeleteInput(e.target.value)}
                  onBlur={applyBulkDeleteAll}
                  onKeyDown={(e) => e.key === "Enter" && applyBulkDeleteAll()}
                />
                <button
                  type="button"
                  onClick={applyBulkDeleteAll}
                  className="shrink-0 px-3.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Output Format
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60">
                <button
                  type="button"
                  onClick={() => setDownloadMode("zip")}
                  className={`py-2 px-1 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex flex-col items-center justify-center text-center ${
                    downloadMode === "zip"
                      ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-md ring-1 ring-blue-500/20"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  <span>ZIP</span>
                  <span className="text-[9px] font-normal leading-tight opacity-75 mt-0.5">
                    Recommended
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDownloadMode("single")}
                  className={`py-2 px-1 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex flex-col items-center justify-center text-center ${
                    downloadMode === "single"
                      ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-md ring-1 ring-blue-500/20"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  <span>Individual</span>
                  <span className="text-[9px] font-normal leading-tight opacity-75 mt-0.5">
                    Separate PDFs
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDownloadMode("merge")}
                  className={`py-2 px-1 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer flex flex-col items-center justify-center text-center ${
                    downloadMode === "merge"
                      ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-md ring-1 ring-blue-500/20"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  <span>Merge</span>
                  <span className="text-[9px] font-normal leading-tight opacity-75 mt-0.5">
                    Single PDF
                  </span>
                </button>
              </div>
            </div>

            <button
              onClick={processPDFs}
              disabled={loading || anyLoading}
              className="w-full cursor-pointer bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold py-2.5 rounded-xl disabled:opacity-50 transition shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2"
            >
              {loading && <IconSpinner className="w-4 h-4" />}
              {loading
                ? `Processing\u2026 ${exportProgress}%`
                : anyLoading
                ? "Reading pages\u2026"
                : `Download ${stats.files ? `(${stats.files} file${stats.files === 1 ? "" : "s"})` : ""}`}
            </button>
            {loading && (
              <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-200"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            )}

            <button
              onClick={handleReset}
              disabled={loading}
              className="w-full border cursor-pointer font-medium border-slate-200 dark:border-slate-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 py-2 rounded-xl transition text-xs"
            >
              Clear all files
            </button>
          </div>
        )}
      </div>

      {/* Preview modal */}
      {previewPage && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setPreviewPage(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 max-w-lg w-full max-h-[85vh] flex flex-col items-center gap-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between w-full border-b border-slate-100 dark:border-slate-800 pb-3">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate pr-2">
                {previewPage.fileName} — Page {previewPage.pageNo}
              </p>
              <button
                onClick={() => setPreviewPage(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 transition"
                aria-label="Close preview"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 flex items-center justify-center overflow-auto w-full p-2 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
              <img
                src={previewPage.img}
                alt={`Page ${previewPage.pageNo} preview`}
                className="max-w-full max-h-[60vh] object-contain rounded-lg shadow-md"
                style={{ transform: `rotate(${previewPage.rotation}deg)` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-xs">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`text-sm px-4 py-2.5 rounded-lg shadow-lg text-white animate-[fadeIn_0.15s_ease-out]
              ${t.type === "error" ? "bg-red-600" : t.type === "success" ? "bg-emerald-600" : "bg-slate-800"}`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
