import type { PDFDocumentProxy } from "pdfjs-dist";
import type { CitationRef, Rect, RefKind, Size } from "./types";
import type { TextLine } from "./text";
import { textContentToLines } from "./text";
import { citationsForPage } from "./citations";
import { detectCaptionHeadline, detectEquationEnd } from "./captions";

export interface CaptionEntry {
  label: string;
  kind: RefKind;
  number: string;
  page: number;
  /** Bounding box of the caption line, in base viewport coordinates. */
  rect: Rect;
  text: string;
  score: number;
}

export interface DocIndex {
  pageSizes: Size[];
  linesByPage: Map<number, TextLine[]>;
  refsByPage: Map<number, CitationRef[]>;
  captions: Map<string, CaptionEntry[]>;
  referenceCount: number;
  targetLabelCount: number;
}

/**
 * One pass over all pages: extract text lines, build the caption/equation index
 * and collect clickable references. No network, no server.
 */
export async function buildDocIndex(
  pdf: PDFDocumentProxy,
  onProgress?: (done: number, total: number) => void,
): Promise<DocIndex> {
  const total = pdf.numPages;
  const pageSizes: Size[] = [];
  const linesByPage = new Map<number, TextLine[]>();
  const refsByPage = new Map<number, CitationRef[]>();
  const captions = new Map<string, CaptionEntry[]>();

  for (let p = 0; p < total; p++) {
    const page = await pdf.getPage(p + 1);
    const viewport = page.getViewport({ scale: 1 });
    pageSizes.push({ width: viewport.width, height: viewport.height });

    let lines: TextLine[] = [];
    try {
      const content = await page.getTextContent();
      lines = textContentToLines(content.items, viewport);
    } catch {
      lines = [];
    }
    linesByPage.set(p, lines);

    const skips = new Map<number, number>();
    lines.forEach((line, li) => {
      const headline = detectCaptionHeadline(line);
      if (headline && headline.score >= 2) {
        const entry: CaptionEntry = {
          label: `${headline.kind}:${headline.number}`,
          kind: headline.kind,
          number: headline.number,
          page: p,
          rect: line.rect,
          text: line.text.trim(),
          score: headline.score,
        };
        const arr = captions.get(entry.label);
        if (arr) arr.push(entry);
        else captions.set(entry.label, [entry]);
        skips.set(li, headline.end);
      }
      const eq = detectEquationEnd(line);
      if (eq) {
        const label = `equation:${eq.number}`;
        const entry: CaptionEntry = {
          label,
          kind: "equation",
          number: eq.number,
          page: p,
          rect: line.rect,
          text: line.text.trim(),
          score: 2,
        };
        const arr = captions.get(label);
        if (arr) arr.push(entry);
        else captions.set(label, [entry]);
      }
    });

    refsByPage.set(
      p,
      citationsForPage(lines, p, (li) => skips.get(li) ?? 0),
    );
    onProgress?.(p + 1, total);
    if ((p + 1) % 3 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  for (const arr of captions.values()) arr.sort((a, b) => b.score - a.score);

  let referenceCount = 0;
  for (const refs of refsByPage.values()) referenceCount += refs.length;

  return {
    pageSizes,
    linesByPage,
    refsByPage,
    captions,
    referenceCount,
    targetLabelCount: captions.size,
  };
}
