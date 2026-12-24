import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "./pdfjs";
import type { CitationRef, Rect, Size } from "./types";

interface Props {
  doc: PDFDocumentProxy;
  pageIndex: number;
  pageSize: Size;
  cssScale: number;
  refs: CitationRef[];
  activeRefId: string | null;
  flashRect?: Rect | null;
  onRefClick: (ref: CitationRef) => void;
  scrollRoot: HTMLElement | null;
  registerPage: (pageIndex: number, el: HTMLDivElement | null) => void;
}

/** One PDF page: lazy canvas render + clickable reference chips. */
export function PageView({
  doc,
  pageIndex,
  pageSize,
  cssScale,
  refs,
  activeRefId,
  flashRect,
  onRefClick,
  scrollRoot,
  registerPage,
}: Props) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = holderRef.current;
    registerPage(pageIndex, el);
    return () => registerPage(pageIndex, null);
  }, [pageIndex, registerPage]);

  useEffect(() => {
    const el = holderRef.current;
    if (!el || !scrollRoot) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { root: scrollRoot, rootMargin: "1100px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendered(false);

    (async () => {
      const page = await doc.getPage(pageIndex + 1);
      if (cancelled) return;
      const viewport = page.getViewport({ scale: cssScale * dpr });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      canvas.style.width = `${Math.floor(pageSize.width * cssScale)}px`;
      canvas.style.height = `${Math.floor(pageSize.height * cssScale)}px`;
      task = page.render({ canvas, viewport });
      await task.promise;
      if (!cancelled) setRendered(true);
    })().catch((err: unknown) => {
      const name = (err as { name?: string } | null)?.name;
      if (!cancelled && name !== "RenderingCancelledException") console.error(err);
    });

    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        /* ignore */
      }
    };
  }, [visible, cssScale, doc, pageIndex, pageSize.width, pageSize.height]);

  const width = pageSize.width * cssScale;
  const height = pageSize.height * cssScale;

  return (
    <div
      ref={holderRef}
      className={`page ${rendered ? "" : "page-pending"}`}
      data-page-index={pageIndex}
      style={{ width, height }}
    >
      <canvas ref={canvasRef} className="page-canvas" style={{ opacity: rendered ? 1 : 0 }} />
      {refs.map((ref) => (
        <button
          key={ref.id}
          type="button"
          className={`ref-chip ${activeRefId === ref.id ? "active" : ""}`}
          style={{
            left: ref.rect.x * cssScale,
            top: ref.rect.y * cssScale,
            width: Math.max(ref.rect.w * cssScale, 8),
            height: Math.max(ref.rect.h * cssScale, 8),
          }}
          onClick={(e) => {
            e.stopPropagation();
            onRefClick(ref);
          }}
          title={`点击查看 ${ref.raw}`}
          aria-label={`查看 ${ref.raw}`}
          data-ref-label={ref.label}
          data-ref-raw={ref.raw}
        />
      ))}
      {flashRect && (
        <div
          className="flash-rect"
          style={{
            left: flashRect.x * cssScale,
            top: flashRect.y * cssScale,
            width: flashRect.w * cssScale,
            height: flashRect.h * cssScale,
          }}
        />
      )}
    </div>
  );
}
