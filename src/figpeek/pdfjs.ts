import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const getDocument = pdfjs.getDocument;
export type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";

/** Shared getDocument options: CMaps + standard fonts are required to decode CJK PDFs. */
export function documentParams(data: Uint8Array) {
  const base = import.meta.env.BASE_URL || "/";
  return {
    data,
    useSystemFonts: true,
    cMapUrl: `${base}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
  };
}
