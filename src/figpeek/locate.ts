import { OPS } from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { CaptionEntry, DocIndex } from "./index";
import type { CitationRef, Rect, TargetInfo, TargetSource } from "./types";
import { clampRect, padRect, rectsOverlap, unionRects } from "./geometry";

interface PageLink {
  rect: Rect;
  dest: string | unknown[];
}

interface AnnotationLike {
  subtype?: string;
  rect?: number[];
  dest?: string | unknown[] | null;
  url?: string | null;
}

interface LinkDest {
  page: number;
  x?: number;
  y?: number;
}

interface GraphicBoxes {
  images: Rect[];
  drawings: Rect[];
}

export interface Locator {
  doc: PDFDocumentProxy;
  index: DocIndex;
  links: Map<number, PageLink[]>;
  graphics: Map<number, GraphicBoxes>;
}

export function createLocator(doc: PDFDocumentProxy, index: DocIndex): Locator {
  return { doc, index, links: new Map(), graphics: new Map() };
}

type BaseViewport = ReturnType<PDFPageProxy["getViewport"]>;

/* ------------------------------------------------------------------ */
/* Link annotations                                                    */
/* ------------------------------------------------------------------ */

async function getPageLinks(pageIndex: number, ctx: Locator): Promise<PageLink[]> {
  const cached = ctx.links.get(pageIndex);
  if (cached) return cached;
  const out: PageLink[] = [];
  try {
    const page = await ctx.doc.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale: 1 });
    const annots = (await page.getAnnotations()) as unknown as AnnotationLike[];
    for (const a of annots) {
      if (a.subtype !== "Link" || !a.dest) continue;
      if (!Array.isArray(a.rect) || a.rect.length < 4) continue;
      const r = a.rect.map(Number);
      if (r.some((v) => !Number.isFinite(v))) continue;
      const vr = viewport.convertToViewportRectangle([r[0], r[1], r[2], r[3]]);
      const rect: Rect = {
        x: Math.min(vr[0], vr[2]),
        y: Math.min(vr[1], vr[3]),
        w: Math.abs(vr[2] - vr[0]),
        h: Math.abs(vr[3] - vr[1]),
      };
      if (rect.w > 0 && rect.h > 0) out.push({ rect, dest: a.dest });
    }
  } catch {
    /* ignore malformed annotations */
  }
  ctx.links.set(pageIndex, out);
  return out;
}

async function resolveLinkDestination(
  doc: PDFDocumentProxy,
  dest: string | unknown[],
): Promise<LinkDest | null> {
  let resolved: unknown = dest;
  if (typeof resolved === "string") {
    try {
      resolved = await doc.getDestination(resolved);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(resolved) || resolved.length === 0) return null;
  const pageRef = resolved[0];
  let pageIndex = -1;
  if (typeof pageRef === "number") {
    pageIndex = pageRef;
  } else if (pageRef && typeof pageRef === "object") {
    try {
      pageIndex = await doc.getPageIndex(pageRef as { num: number; gen: number });
    } catch {
      return null;
    }
  }
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= doc.numPages) return null;

  const mode =
    resolved[1] && typeof resolved[1] === "object"
      ? (resolved[1] as { name?: string }).name
      : typeof resolved[1] === "string"
        ? resolved[1]
        : undefined;
  let x: number | undefined;
  let y: number | undefined;
  if (mode === "XYZ") {
    if (typeof resolved[2] === "number") x = resolved[2];
    if (typeof resolved[3] === "number") y = resolved[3];
  } else if (mode === "FitH" || mode === "FitBH") {
    if (typeof resolved[2] === "number") y = resolved[2];
  } else if (mode === "FitR") {
    if (typeof resolved[2] === "number") x = resolved[2];
    if (typeof resolved[5] === "number") y = resolved[5];
  }
  return { page: pageIndex, x, y };
}

async function findLink(ref: CitationRef, ctx: Locator): Promise<LinkDest | null> {
  try {
    const links = await getPageLinks(ref.page, ctx);
    const hit = links.find((l) => rectsOverlap(l.rect, ref.rect, 3));
    if (!hit) return null;
    return resolveLinkDestination(ctx.doc, hit.dest);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Graphics: embedded images + vector drawing paths                    */
/* ------------------------------------------------------------------ */

const IMAGE_OPS = new Set<number>(
  [
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintImageMaskXObject,
    OPS.paintImageXObjectRepeat,
    OPS.paintImageMaskXObjectRepeat,
    OPS.paintInlineImageXObjectGroup,
    OPS.paintImageMaskXObjectGroup,
    OPS.paintSolidColorImageMask,
  ].filter((v): v is number => typeof v === "number"),
);

const PAINT_OPS = new Set<number>(
  [
    OPS.fill,
    OPS.eoFill,
    OPS.stroke,
    OPS.closeStroke,
    OPS.fillStroke,
    OPS.eoFillStroke,
    OPS.closeFillStroke,
    OPS.closeEOFillStroke,
  ].filter((v): v is number => typeof v === "number"),
);

/** Canvas-style matrix composition: apply m2 after m1. */
function multiply(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function pointsToRect(
  points: [number, number][],
  ctm: number[],
  base: BaseViewport,
): Rect | null {
  const vp = points.map(([x, y]) => {
    const [px, py] = applyMatrix(ctm, x, y);
    return base.convertToViewportPoint(px, py);
  });
  const xs = vp.map((p) => p[0]);
  const ys = vp.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const x1 = Math.max(...xs);
  const y1 = Math.max(...ys);
  if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function expandRect(rect: Rect | null, other: Rect | null): Rect | null {
  const list = [rect, other].filter((r): r is Rect => r !== null);
  return unionRects(list);
}

/**
 * Drop page backgrounds (including full-page watermark images), header/footer
 * hairlines and specks.
 */
function filterBoxes(boxes: Rect[], width: number, height: number): Rect[] {
  const pageArea = width * height;
  const out: Rect[] = [];
  for (const b of boxes) {
    if (!(b.w > 0 && b.h > 0)) continue;
    if (b.w * b.h < 12) continue;
    if (b.w * b.h > pageArea * 0.85) continue;
    // Mostly off-page (e.g. tiled watermark tiles hanging over the edge).
    const ix = Math.max(0, Math.min(b.x + b.w, width) - Math.max(b.x, 0));
    const iy = Math.max(0, Math.min(b.y + b.h, height) - Math.max(b.y, 0));
    if (ix * iy < b.w * b.h * 0.5) continue;
    // Decorative rules (section dividers / page hairlines): long and very thin.
    if (b.h < 2.5 && b.w > width * 0.55) continue;
    if (b.w < 2.5 && b.h > height * 0.55) continue;
    out.push(b);
  }
  return out;
}

async function getGraphics(
  pageIndex: number,
  page: PDFPageProxy,
  base: BaseViewport,
  ctx: Locator,
): Promise<GraphicBoxes> {
  const cached = ctx.graphics.get(pageIndex);
  if (cached) return cached;
  const images: Rect[] = [];
  const drawings: Rect[] = [];
  const imageInstances = new Map<string, Rect[]>();
  const W = base.width;
  const H = base.height;
  try {
    const { fnArray, argsArray } = await page.getOperatorList();
    const stack: number[][] = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    let pendingPath: Rect | null = null;

    for (let i = 0; i < fnArray.length; i++) {
      const fn = fnArray[i];
      const args = argsArray[i] as unknown[] | undefined;
      if (fn === OPS.save) {
        stack.push(ctm);
      } else if (fn === OPS.restore) {
        ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform) {
        if (args && args.length >= 6) {
          const m = args.slice(0, 6).map(Number);
          if (m.every(Number.isFinite)) ctm = multiply(ctm, m);
        }
      } else if (fn === OPS.paintFormXObjectBegin) {
        stack.push(ctm);
        const matrix = args?.[0];
        if (Array.isArray(matrix) && matrix.length === 6) {
          const m = matrix.map(Number);
          if (m.every(Number.isFinite)) ctm = multiply(ctm, m);
        }
      } else if (fn === OPS.paintFormXObjectEnd) {
        ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.moveTo || fn === OPS.lineTo) {
        if (args && args.length >= 2) {
          const r = pointsToRect([[Number(args[0]), Number(args[1])]], ctm, base);
          pendingPath = expandRect(pendingPath, r);
        }
      } else if (fn === OPS.curveTo) {
        if (args && args.length >= 6) {
          const pts: [number, number][] = [
            [Number(args[0]), Number(args[1])],
            [Number(args[2]), Number(args[3])],
            [Number(args[4]), Number(args[5])],
          ];
          pendingPath = expandRect(pendingPath, pointsToRect(pts, ctm, base));
        }
      } else if (fn === OPS.curveTo2 || fn === OPS.curveTo3) {
        if (args && args.length >= 4) {
          const pts: [number, number][] = [
            [Number(args[0]), Number(args[1])],
            [Number(args[2]), Number(args[3])],
          ];
          pendingPath = expandRect(pendingPath, pointsToRect(pts, ctm, base));
        }
      } else if (fn === OPS.rectangle) {
        if (args && args.length >= 4) {
          const x = Number(args[0]);
          const y = Number(args[1]);
          const w = Number(args[2]);
          const h = Number(args[3]);
          const pts: [number, number][] = [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ];
          pendingPath = expandRect(pendingPath, pointsToRect(pts, ctm, base));
        }
      } else if (fn === OPS.constructPath) {
        // args = [paintOp, pathData, minMax]. In pdf.js v5 the paint operation
        // (fill / stroke / clip / endPath) is folded into the constructPath args;
        // minMax is a typed array [x0, y0, x1, y1] in user space.
        const drawOp = Number(args?.[0]);
        const minMax = args?.[2] as ArrayLike<number> | undefined;
        let rect: Rect | null = null;
        if (minMax && typeof minMax === "object" && minMax.length >= 4) {
          const x0 = Number(minMax[0]);
          const y0 = Number(minMax[1]);
          const x1 = Number(minMax[2]);
          const y1 = Number(minMax[3]);
          if ([x0, y0, x1, y1].every(Number.isFinite)) {
            const pts: [number, number][] = [
              [x0, y0],
              [x1, y0],
              [x1, y1],
              [x0, y1],
            ];
            rect = pointsToRect(pts, ctm, base);
          }
        }
        if (PAINT_OPS.has(drawOp)) {
          if (rect) drawings.push(rect);
          pendingPath = null;
        } else if (drawOp === OPS.clip || drawOp === OPS.eoClip || drawOp === OPS.endPath) {
          pendingPath = null;
        } else {
          pendingPath = expandRect(pendingPath, rect);
        }
      } else if (fn === OPS.clip || fn === OPS.eoClip || fn === OPS.endPath) {
        pendingPath = null;
      } else if (PAINT_OPS.has(fn)) {
        if (pendingPath) drawings.push(pendingPath);
        pendingPath = null;
      } else if (IMAGE_OPS.has(fn)) {
        const corners: [number, number][] = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ];
        const rect = pointsToRect(corners, ctm, base);
        if (rect) {
          const id = args?.[0];
          const key = typeof id === "string" || typeof id === "number" ? String(id) : `anon-${i}`;
          const list = imageInstances.get(key);
          if (list) list.push(rect);
          else imageInstances.set(key, [rect]);
        }
      }
    }
  } catch {
    /* operator lists are best-effort; caption heuristics still work */
  }
  // The same image XObject painted many times is almost always a tiled
  // watermark / background pattern rather than figure content.
  for (const list of imageInstances.values()) {
    if (list.length >= 4) continue;
    images.push(...list);
  }
  const result: GraphicBoxes = {
    images: filterBoxes(images, W, H),
    drawings: filterBoxes(drawings, W, H),
  };
  ctx.graphics.set(pageIndex, result);
  return result;
}

/* ------------------------------------------------------------------ */
/* Crop selection                                                      */
/* ------------------------------------------------------------------ */

/**
 * Given the caption line, collect the cluster of graphics (images + vector
 * drawings) that belongs to that figure/table: pick the side of the caption
 * where graphics sit closest (above for figures, below for table captions),
 * then grow the cluster through touching boxes.
 */
function findCaptionCluster(boxes: Rect[], caption: Rect, W: number, H: number): Rect | null {
  if (boxes.length === 0) return null;
  const overlapX = (b: Rect, area: Rect, pad: number) =>
    b.x < area.x + area.w + pad && b.x + b.w > area.x - pad;

  const above = boxes.filter((b) => b.y + b.h <= caption.y + 1 && overlapX(b, caption, 22));
  const below = boxes.filter((b) => b.y >= caption.y + caption.h - 1 && overlapX(b, caption, 22));
  const distAbove = above.length
    ? Math.min(...above.map((b) => Math.max(0, caption.y - (b.y + b.h))))
    : Number.POSITIVE_INFINITY;
  const distBelow = below.length
    ? Math.min(...below.map((b) => Math.max(0, b.y - (caption.y + caption.h))))
    : Number.POSITIVE_INFINITY;
  if (!Number.isFinite(distAbove) && !Number.isFinite(distBelow)) return null;

  // A caption whose nearest graphic is far away is probably a cross-page figure
  // / table or a body sentence; don't grab an unrelated figure from elsewhere.
  if (Math.min(distAbove, distBelow) > 120) return null;

  const goAbove = distAbove <= distBelow;
  const pool = goAbove ? above : below;
  const minDist = goAbove ? distAbove : distBelow;

  const selected = new Set<Rect>();
  for (const b of pool) {
    const d = goAbove ? caption.y - (b.y + b.h) : b.y - (caption.y + caption.h);
    if (d <= minDist + 6) selected.add(b);
  }
  let union = unionRects([...selected]);
  if (!union) return null;

  const gapTol = 30;
  let guard = 0;
  let changed = true;
  while (changed && guard++ < 80) {
    changed = false;
    const u = union;
    for (const b of boxes) {
      if (selected.has(b)) continue;
      if (!overlapX(b, u, 22)) continue;
      if (b.y + b.h < u.y - gapTol || b.y > u.y + u.h + gapTol) continue;
      selected.add(b);
      const next = unionRects([...selected]);
      if (next) union = next;
      changed = true;
      if (selected.size > 2500) break;
    }
  }
  // Do not swallow (almost) the whole page; fall back to the caption heuristic.
  if (union.w * union.h > W * H * 0.85) return null;
  return union;
}

/**
 * Filtered graphic boxes for a page: drops watermark tiles, page frames and
 * backgrounds that lie on top of body text. Real figures/tables don't overlap
 * three or more long text lines.
 */
async function getTargetBoxes(
  ctx: Locator,
  pageIndex: number,
  page: PDFPageProxy,
  base: BaseViewport,
): Promise<Rect[]> {
  const graphics = await getGraphics(pageIndex, page, base, ctx);
  // Full-width body lines only: figure-internal labels are short / narrow and
  // must not disqualify the figure's own frame.
  const longLines = (ctx.index.linesByPage.get(pageIndex) ?? []).filter(
    (l) => l.text.trim().length >= 24 && l.rect.w >= base.width * 0.45,
  );
  return [...graphics.images, ...graphics.drawings].filter((b) => {
    let hits = 0;
    for (const l of longLines) {
      const hOver = Math.min(b.x + b.w, l.rect.x + l.rect.w) - Math.max(b.x, l.rect.x);
      if (hOver < 24) continue;
      const vOver = Math.min(b.y + b.h, l.rect.y + l.rect.h) - Math.max(b.y, l.rect.y);
      if (vOver < l.rect.h * 0.5) continue;
      hits += 1;
      if (hits >= 3) return false;
    }
    return true;
  });
}

async function computeCrop(
  ctx: Locator,
  pageIndex: number,
  page: PDFPageProxy,
  base: BaseViewport,
  kind: TargetInfo["kind"],
  caption?: Rect,
  anchor?: { x: number; y: number },
): Promise<Rect> {
  const W = base.width;
  const H = base.height;
  const boxes = await getTargetBoxes(ctx, pageIndex, page, base);

  // Equation: a single line, crop tightly around it.
  if (kind === "equation" && caption) {
    const rect: Rect = {
      x: caption.x - 18,
      y: caption.y - 12,
      w: caption.w + 36,
      h: caption.h + 24,
    };
    return clampRect(rect, W, H);
  }

  if (caption) {
    const cluster = findCaptionCluster(boxes, caption, W, H);
    if (cluster) return clampRect(padRect(cluster, 8), W, H);

    // No graphics found (or cluster too large): fall back to a caption-based
    // region so the user still sees the area above/below the caption.
    const capW = Math.max(caption.w, W * 0.2);
    const captionNearTop = caption.y < H * 0.35;
    let x: number;
    let width: number;
    let y: number;
    let height: number;
    if (captionNearTop) {
      x = W * 0.06;
      width = W * 0.88;
      y = caption.y + caption.h + 6;
      height = Math.min(H - y, H * 0.55);
    } else {
      const fullWidth = capW >= W * 0.45;
      width = fullWidth ? W * 0.88 : Math.min(W, Math.max(capW + 110, W * 0.46));
      x = fullWidth ? W * 0.06 : Math.max(0, Math.min(caption.x - 16, W - width));
      y = Math.max(0, caption.y - H * 0.5);
      const bottom = Math.min(H, caption.y + caption.h + 12);
      height = Math.max(60, bottom - y);
    }
    return clampRect({ x, y, w: Math.max(width, 60), h: Math.max(height, 60) }, W, H);
  }

  if (anchor) {
    const near = boxes.filter(
      (b) =>
        Math.abs(b.y + b.h / 2 - anchor.y) < H * 0.45 &&
        Math.abs(b.x + b.w / 2 - anchor.x) < W * 0.45,
    );
    if (near.length > 0) {
      const union = unionRects(near);
      if (union) return clampRect(padRect(union, 8), W, H);
    }
    const width = W * 0.62;
    const height = H * 0.46;
    const x = Math.max(0, Math.min(anchor.x - width / 2, W - width));
    const y = Math.max(0, Math.min(anchor.y - height / 2, H - height));
    return clampRect({ x, y, w: width, h: height }, W, H);
  }

  if (boxes.length > 0) {
    const union = unionRects(boxes);
    if (union) return clampRect(padRect(union, 8), W, H);
  }
  return { x: 0, y: 0, w: W, h: H };
}

/* ------------------------------------------------------------------ */
/* Public entry point                                                  */
/* ------------------------------------------------------------------ */

/**
 * Resolve a citation to a target page and a crop region. PDF link annotations win;
 * otherwise the caption index is used; otherwise a region around the link anchor.
 */
export async function locateTarget(ref: CitationRef, ctx: Locator): Promise<TargetInfo | null> {
  const candidates = ctx.index.captions.get(ref.label) ?? [];
  const link = await findLink(ref, ctx);

  let chosen: CaptionEntry | undefined;
  let targetPage: number | undefined;
  if (link) {
    targetPage = link.page;
    chosen = candidates.find((c) => c.page === link.page);
  } else if (candidates.length > 0) {
    // Several lines may look like a caption (e.g. body sentence "图 3 左侧所示…").
    // Prefer a candidate that actually has a cluster of graphics next to it.
    let validated: CaptionEntry | undefined;
    for (const cand of candidates) {
      try {
        const pg = await ctx.doc.getPage(cand.page + 1);
        const vp = pg.getViewport({ scale: 1 });
        const boxes = await getTargetBoxes(ctx, cand.page, pg, vp);
        if (findCaptionCluster(boxes, cand.rect, vp.width, vp.height)) {
          validated = cand;
          break;
        }
      } catch {
        /* try the next candidate */
      }
    }
    chosen = validated ?? candidates[0];
    targetPage = chosen.page;
  }
  if (targetPage === undefined) return null;
  if (targetPage < 0 || targetPage >= ctx.doc.numPages) return null;

  let page: PDFPageProxy;
  try {
    page = await ctx.doc.getPage(targetPage + 1);
  } catch {
    return null;
  }
  const base = page.getViewport({ scale: 1 });

  let anchor: { x: number; y: number } | undefined;
  if (link && link.page === targetPage && link.x !== undefined && link.y !== undefined) {
    const [vx, vy] = base.convertToViewportPoint(link.x, link.y);
    anchor = { x: vx, y: vy };
  } else if (link && link.page === targetPage) {
    anchor = { x: base.width / 2, y: base.height * 0.4 };
  }

  const crop = await computeCrop(ctx, targetPage, page, base, ref.kind, chosen?.rect, anchor);
  const source: TargetSource = chosen ? (link ? "link" : "caption") : "anchor";

  return {
    id: `${ref.label}@${targetPage}`,
    label: ref.label,
    kind: ref.kind,
    raw: ref.raw,
    page: targetPage,
    pageSize: { width: base.width, height: base.height },
    crop,
    caption: chosen?.text,
    captionRect: chosen?.rect,
    source,
  };
}
