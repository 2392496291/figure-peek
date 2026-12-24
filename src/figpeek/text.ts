import type { PDFPageProxy } from "pdfjs-dist";
import type { Rect } from "./types";
import { unionRects } from "./geometry";

export interface CharBox {
  ch: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextLine {
  text: string;
  chars: CharBox[];
  rect: Rect;
}

type TextContentItems = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>["items"];
type Viewport = ReturnType<PDFPageProxy["getViewport"]>;

interface RawItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  eol: boolean;
}

/**
 * Convert full-width characters to ASCII while preserving string length, so regex
 * indices keep matching the character positions of the original text.
 */
export function foldWidth(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xff01 && code <= 0xff5e) out += String.fromCharCode(code - 0xfee0);
    else if (code === 0x3000) out += " ";
    else out += text[i];
  }
  return out;
}

/**
 * Turn pdf.js text items into visual lines, each carrying per-character boxes in
 * page viewport coordinates at scale 1 (origin top-left). Two text columns on the
 * same baseline are split into separate lines using a gap threshold.
 */
export function textContentToLines(items: TextContentItems, viewport: Viewport): TextLine[] {
  const raw: RawItem[] = [];
  for (const item of items) {
    if (!("str" in item)) continue;
    const str = item.str;
    if (!str) {
      if (item.hasEOL && raw.length > 0) raw[raw.length - 1].eol = true;
      continue;
    }
    const tx = Number(item.transform?.[4] ?? 0);
    const ty = Number(item.transform?.[5] ?? 0);
    const [vx, vy] = viewport.convertToViewportPoint(tx, ty);
    const h = Math.max(1, Number(item.height) || 1);
    const w = Math.max(0, Number(item.width) || 0);
    raw.push({ str, x: vx, y: vy - h, w, h, eol: Boolean(item.hasEOL) });
  }

  raw.sort((a, b) => a.y - b.y || a.x - b.x);

  const rows: RawItem[][] = [];
  for (const item of raw) {
    const row = rows[rows.length - 1];
    if (row) {
      const ref = row[0];
      const tolerance = Math.max(2, 0.45 * Math.max(ref.h, item.h));
      if (Math.abs(item.y - ref.y) <= tolerance) {
        row.push(item);
        continue;
      }
    }
    rows.push([item]);
  }

  const lines: TextLine[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    const groups: RawItem[][] = [];
    let current: RawItem[] = [];
    for (const item of row) {
      const prev = current[current.length - 1];
      if (prev) {
        const gap = item.x - (prev.x + prev.w);
        const threshold = Math.max(20, 1.6 * Math.max(prev.h, item.h));
        if (gap > threshold || prev.eol) {
          groups.push(current);
          current = [];
        }
      }
      current.push(item);
    }
    if (current.length > 0) groups.push(current);

    const rowLines: TextLine[] = [];
    for (const group of groups) {
      const line = buildLine(group);
      if (!line || line.text.trim().length === 0) continue;
      const prev = rowLines[rowLines.length - 1];
      if (prev && isEquationNumberOnly(line.text)) {
        rowLines[rowLines.length - 1] = appendLine(prev, line);
        continue;
      }
      rowLines.push(line);
    }
    lines.push(...rowLines);
  }
  return lines;
}

const EQ_NUMBER_ONLY = /^[（(]\s*[A-Za-z]?[.\-]?\d+(?:\s*[.\-–—]\s*\d+)*\s*[）)]$/;

function isEquationNumberOnly(text: string): boolean {
  return EQ_NUMBER_ONLY.test(foldWidth(text).trim());
}

/** Attach a widely separated "(3)" fragment to the equation text on the same baseline. */
function appendLine(prev: TextLine, tail: TextLine): TextLine {
  const gapX = tail.rect.x - (prev.rect.x + prev.rect.w);
  const space: CharBox = {
    ch: " ",
    x: prev.rect.x + prev.rect.w + Math.max(1, gapX * 0.4),
    y: tail.rect.y,
    w: Math.max(2, Math.min(Math.max(gapX, 2), 16)),
    h: tail.rect.h,
  };
  const chars = [...prev.chars, space, ...tail.chars];
  const rect = unionRects(
    chars.filter((c) => c.w > 0).map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
  )!;
  return { text: `${prev.text} ${tail.text}`, chars, rect };
}

function buildLine(group: RawItem[]): TextLine | null {
  const chars: CharBox[] = [];
  let prevEnd: number | null = null;
  let prevH = 10;
  for (const item of group) {
    if (prevEnd !== null) {
      const gap = item.x - prevEnd;
      if (gap > Math.max(0.22 * Math.max(prevH, item.h), 1.4)) {
        const sw = Math.min(Math.max(gap * 0.45, 1), 40);
        chars.push({
          ch: " ",
          x: prevEnd + Math.max(0, (gap - sw) / 2),
          y: item.y,
          w: sw,
          h: item.h,
        });
      }
    }
    const charsArr = item.str.split("");
    const count = charsArr.length;
    const cw = count > 0 ? (item.w > 0 ? item.w / count : item.h * 0.55) : 0;
    for (let i = 0; i < count; i++) {
      chars.push({ ch: charsArr[i], x: item.x + i * cw, y: item.y, w: cw, h: item.h });
    }
    prevEnd = item.x + (item.w > 0 ? item.w : count * item.h * 0.55);
    prevH = item.h;
  }
  if (chars.length === 0) return null;
  const boxes = chars
    .filter((c) => c.w > 0)
    .map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }));
  const rect = unionRects(boxes);
  if (!rect) return null;
  return { text: chars.map((c) => c.ch).join(""), chars, rect };
}
