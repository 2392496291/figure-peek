import type { PDFDocumentProxy } from "./pdfjs";
import type { Rect, TargetInfo } from "./types";

export interface RenderedTarget {
  canvas: HTMLCanvasElement;
  cssWidth: number;
  cssHeight: number;
}

/**
 * Render the target page and copy the target crop into a standalone canvas.
 * `width` is the desired CSS width of the result; resolution follows devicePixelRatio.
 */
export async function renderTargetImage(
  doc: PDFDocumentProxy,
  target: TargetInfo,
  opts: { width: number; fullPage?: boolean },
): Promise<RenderedTarget> {
  const page = await doc.getPage(target.page + 1);
  const base = page.getViewport({ scale: 1 });
  const crop: Rect = opts.fullPage
    ? { x: 0, y: 0, w: base.width, h: base.height }
    : target.crop;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let scale = Math.max(opts.width, 60) / Math.max(crop.w, 1);
  scale = Math.max(0.45, Math.min(scale, 4));
  const maxPixels = 14_000_000;
  const area = base.width * scale * dpr * base.height * scale * dpr;
  if (area > maxPixels) scale *= Math.sqrt(maxPixels / area);

  const viewport = page.getViewport({ scale: scale * dpr });
  const full = document.createElement("canvas");
  full.width = Math.max(1, Math.floor(viewport.width));
  full.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas: full, viewport });
  await task.promise;

  const sx = Math.max(0, Math.floor(crop.x * scale * dpr));
  const sy = Math.max(0, Math.floor(crop.y * scale * dpr));
  const sw = Math.max(1, Math.min(full.width - sx, Math.ceil(crop.w * scale * dpr)));
  const sh = Math.max(1, Math.min(full.height - sy, Math.ceil(crop.h * scale * dpr)));

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return { canvas: out, cssWidth: Math.round(sw / dpr), cssHeight: Math.round(sh / dpr) };
}
