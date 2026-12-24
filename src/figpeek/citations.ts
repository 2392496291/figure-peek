import type { CitationRef, Rect, RefKind } from "./types";
import type { TextLine } from "./text";
import { foldWidth } from "./text";
import { unionRects } from "./geometry";

export interface DetectedCitation {
  kind: RefKind;
  raw: string;
  number: string;
  label: string;
  /** Start/end index inside line.text (before width folding, indices are identical). */
  start: number;
  end: number;
}

const NUMBER_PATTERN = String.raw`[A-Za-z]?[.-]?\d+(?:\s*[.\-–—]\s*\d+)*(?:[a-z])?`;

const KIND_PATTERNS: { kind: RefKind; re: RegExp }[] = [
  {
    kind: "figure",
    re: new RegExp(
      String.raw`(?:(?<![A-Za-z])(?:Figures?|Figs?\.?)\s*|(?<![地意试])图\s*)[（(]?\s*(${NUMBER_PATTERN})\s*[）)]?`,
      "gi",
    ),
  },
  {
    kind: "table",
    re: new RegExp(
      String.raw`(?:(?<![A-Za-z])(?:Tables?|Tabs?\.?)\s*|(?<![列发代图外])表\s*)[（(]?\s*(${NUMBER_PATTERN})\s*[）)]?`,
      "gi",
    ),
  },
  {
    kind: "equation",
    re: new RegExp(
      String.raw`(?:(?<![A-Za-z])(?:Equations?|Eqns?\.?|Eq\.?)\s*|(?:公式|方程)\s*|(?<![方形模样格仪姿])式\s*)[（(]?\s*(${NUMBER_PATTERN})\s*[）)]?`,
      "gi",
    ),
  },
];

/** Normalise a figure-like number: full-width → ASCII, "3-4"/"3–4" → "3.4", lowercase. */
export function canonicalNumber(input: string): string {
  const folded = foldWidth(input).toLowerCase().replace(/\s+/g, "");
  return folded
    .replace(/[–—−]/g, "-")
    .replace(/-/g, ".")
    .replace(/\.+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

export function makeLabel(kind: RefKind, number: string): string {
  return `${kind}:${canonicalNumber(number)}`;
}

/**
 * Find figure / table / equation references in one line of text.
 * Captions such as "Figure 3. ..." are also detected here; the index removes
 * the caption's own headline so it is not clickable.
 */
export function detectCitationsInLine(line: TextLine): DetectedCitation[] {
  const text = foldWidth(line.text);
  const found: DetectedCitation[] = [];
  for (const { kind, re } of KIND_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const numberRaw = m[1] ?? "";
      if (!numberRaw) continue;
      let end = m.index + m[0].length;
      while (end > m.index && /\s/.test(text[end - 1])) end--;
      const number = canonicalNumber(numberRaw);
      if (!number) continue;
      found.push({
        kind,
        raw: line.text.slice(m.index, end).trim(),
        number,
        label: makeLabel(kind, number),
        start: m.index,
        end,
      });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  // Drop overlapping matches (keep the earlier/longer one).
  const result: DetectedCitation[] = [];
  let lastEnd = -1;
  for (const c of found) {
    if (c.start < lastEnd) continue;
    result.push(c);
    lastEnd = c.end;
  }
  return result;
}

/**
 * Build clickable citations for a whole page. `skipUntil` lets the caller hide the
 * caption's own headline (index of the first non-caption character per line).
 */
export function citationsForPage(
  lines: TextLine[],
  page: number,
  skipUntil?: (lineIndex: number) => number,
): CitationRef[] {
  const refs: CitationRef[] = [];
  lines.forEach((line, li) => {
    const skip = skipUntil ? skipUntil(li) : 0;
    for (const d of detectCitationsInLine(line)) {
      if (d.start < skip) continue;
      const boxes = line.chars
        .slice(d.start, d.end)
        .filter((c) => c.w > 0)
        .map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }));
      const rect = unionRects(boxes);
      if (!rect || rect.w < 1 || rect.h < 1) continue;
      refs.push({
        id: `${page}:${li}:${d.start}:${d.end}:${d.label}`,
        kind: d.kind,
        raw: d.raw,
        number: d.number,
        label: d.label,
        page,
        rect,
      });
    }
  });
  return refs;
}

export function citationRectOf(line: TextLine, start: number, end: number): Rect | null {
  return unionRects(
    line.chars
      .slice(start, end)
      .filter((c) => c.w > 0)
      .map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
  );
}
