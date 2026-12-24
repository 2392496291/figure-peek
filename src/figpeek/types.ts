export type RefKind = "figure" | "table" | "equation";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  width: number;
  height: number;
}

/** A clickable reference such as 「图 3」「Figure 2」「表 1」「Eq. (3)」。 */
export interface CitationRef {
  id: string;
  kind: RefKind;
  /** Original text as it appears in the PDF, e.g. "Figure 3". */
  raw: string;
  /** Normalised number, e.g. "3" or "3.4" or "s3b". */
  number: string;
  /** Canonical key, e.g. "figure:3". */
  label: string;
  /** 0-based page index where the reference appears. */
  page: number;
  /** Bounding box in page viewport coordinates at scale 1 (origin top-left). */
  rect: Rect;
}

export type TargetSource = "link" | "caption" | "anchor";

/** Where and how to show the thing a citation points at. */
export interface TargetInfo {
  /** Stable id, `${label}@${page}`. */
  id: string;
  label: string;
  kind: RefKind;
  /** Original citation text, used for the panel title. */
  raw: string;
  /** 0-based page index of the target. */
  page: number;
  pageSize: Size;
  /** Region to show in the side panel, in base viewport coordinates. */
  crop: Rect;
  caption?: string;
  captionRect?: Rect;
  source: TargetSource;
}

/** A target pinned in the side panel. */
export interface PinnedTarget extends TargetInfo {
  /** Who asked for it; two refs can resolve to the same target. */
  requestedBy: string[];
}
