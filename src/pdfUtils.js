/* Pure utility helpers for PDF Studio by Webnex */

export const MAX_RANGE_SPAN = 5000;
export const A4_SIZE = [595.28, 841.89];

export const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isPdfFile(file) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

export function isImageFile(file) {
  if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

/**
 * Parse page range strings supporting numbers, ranges, "odd", and "even".
 * Returns { pages: Set<number>, odd: boolean, even: boolean, valid: boolean }.
 */
export function parseRangeSpec(input) {
  const pages = new Set();
  let odd = false;
  let even = false;
  let invalidToken = false;

  const tokens = input
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (!tokens.length) return { pages, odd, even, valid: true, empty: true };

  for (const tok of tokens) {
    if (tok === "odd") {
      odd = true;
    } else if (tok === "even") {
      even = true;
    } else if (tok.includes("-")) {
      const parts = tok.split("-").map((s) => s.trim());
      if (parts.length !== 2) {
        invalidToken = true;
        continue;
      }
      let a = parseInt(parts[0], 10);
      let b = parseInt(parts[1], 10);
      if (Number.isNaN(a) || Number.isNaN(b) || (a < 1 && b < 1)) {
        invalidToken = true;
        continue;
      }
      if (a > b) [a, b] = [b, a];
      a = Math.max(1, a);
      const end = Math.min(b, a + MAX_RANGE_SPAN);
      for (let i = a; i <= end; i++) pages.add(i);
    } else {
      const n = parseInt(tok, 10);
      if (!/^\d+$/.test(tok) || Number.isNaN(n) || n < 1) {
        invalidToken = true;
        continue;
      }
      pages.add(n);
    }
  }

  const valid = !invalidToken && (odd || even || pages.size > 0);
  return { pages, odd, even, valid, empty: false };
}

export function matchesRangeSpec(pagePosition, spec) {
  if (spec.odd && pagePosition % 2 === 1) return true;
  if (spec.even && pagePosition % 2 === 0) return true;
  return spec.pages.has(pagePosition);
}

export function describeRangeSpec(spec) {
  if (spec.empty) return "";
  if (!spec.valid) return "Use numbers, ranges, odd, or even (e.g. 1, 3-5, even).";
  const parts = [];
  if (spec.odd) parts.push("odd");
  if (spec.even) parts.push("even");
  if (spec.pages.size > 0) {
    parts.push(`${spec.pages.size} page${spec.pages.size === 1 ? "" : "s"}`);
  }
  return `Matches ${parts.join(" + ")} in each file.`;
}

export function downloadBlob(data, mime, filename) {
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

export function stripExtension(name) {
  return name.replace(/\.[^/.]+$/, "") || "document";
}

export function ensureExtension(name, ext) {
  const cleaned = name.trim().replace(/[<>:"/\\|?*]+/g, "-") || "export";
  return cleaned.toLowerCase().endsWith(ext) ? cleaned : `${cleaned}${ext}`;
}

export function normalizeRotation(deg) {
  return ((deg % 360) + 360) % 360;
}

/**
 * Create a lightweight JPEG thumbnail blob URL from an image File.
 */
export async function renderImageThumbnail(file, maxEdge = 240, quality = 0.78) {
  const bitmapUrl = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) throw new Error("Thumbnail encoding failed");
    return {
      url: URL.createObjectURL(blob),
      width: img.naturalWidth || 600,
      height: img.naturalHeight || 800
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Convert an arbitrary browser-supported image (e.g. WebP) to PNG bytes
 * so pdf-lib can embed it.
 */
export async function imageFileToPngBytes(file) {
  const objectUrl = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    canvas.width = Math.max(1, img.naturalWidth || 1);
    canvas.height = Math.max(1, img.naturalHeight || 1);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG conversion failed");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Scale an image's natural pixel dimensions to sensible PDF point bounds
 * (preserving aspect ratio) so oversized phone photos don't create 50-inch PDFs.
 */
export function fitImageToPdfPoints(width, height, maxLongEdge = 842) {
  const w = Math.max(1, width || 595);
  const h = Math.max(1, height || 842);
  const longEdge = Math.max(w, h);
  if (longEdge <= maxLongEdge) return [w, h];
  const scale = maxLongEdge / longEdge;
  return [w * scale, h * scale];
}
