import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "./pdfjs";
import type { TargetInfo } from "./types";
import { renderTargetImage } from "./preview";
import { clamp } from "./geometry";

interface Props {
  doc: PDFDocumentProxy;
  target: TargetInfo;
  active: boolean;
  onActivate: (id: string) => void;
  onOpenPage: (target: TargetInfo) => void;
  onRemove: (id: string) => void;
}

const KIND_LABEL: Record<TargetInfo["kind"], string> = {
  figure: "图",
  table: "表",
  equation: "式",
};

const SOURCE_LABEL: Record<TargetInfo["source"], string> = {
  link: "PDF 链接",
  caption: "图注定位",
  anchor: "链接锚点",
};

const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;

type DragState = {
  kind: "image" | "h" | "v";
  pointerId: number;
  startX: number;
  startY: number;
  sx: number;
  sy: number;
};

/**
 * A pinned target: renders the target page cropped tightly to the figure/table.
 * Zoom with +/-; pan by dragging the image or the bottom / side sliders.
 */
export function TargetPreview({ doc, target, active, onActivate, onOpenPage, onRemove }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const [boxWidth, setBoxWidth] = useState(0);
  const [fullPage, setFullPage] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [zoom, setZoom] = useState(1);
  /** Scroll position 0..1 per axis (0.5 = centered). */
  const [scroll, setScroll] = useState({ x: 0.5, y: 0.5 });
  const [dragging, setDragging] = useState(false);

  const aspect = fullPage
    ? target.pageSize.height / target.pageSize.width
    : target.crop.h / target.crop.w;
  const fitW = Math.max(boxWidth, 1);
  const fitH = Math.max(1, Math.round(fitW * aspect));
  const contentW = fitW * zoom;
  const contentH = fitH * zoom;
  const overX = Math.max(0, contentW - fitW);
  const overY = Math.max(0, contentH - fitH);
  const panX = overX > 0 ? (0.5 - scroll.x) * overX : 0;
  const panY = overY > 0 ? (0.5 - scroll.y) * overY : 0;

  // Slider geometry (px). Tracks are inset: h: 8px left / 28px right, v: 8px top/bottom.
  const trackW = Math.max(40, boxWidth - 36);
  const thumbW = Math.min(trackW, Math.max(24, (boxWidth / Math.max(contentW, 1)) * trackW));
  const thumbLeft = scroll.x * Math.max(0, trackW - thumbW);
  const trackH = Math.max(20, fitH - 16);
  const thumbH = Math.min(trackH, Math.max(24, (fitH / Math.max(contentH, 1)) * trackH));
  const thumbTop = scroll.y * Math.max(0, trackH - thumbH);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => setBoxWidth(Math.max(40, Math.floor(el.clientWidth)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Render the crop at MAX_ZOOM× the fit width once; CSS zoom below just scales it.
  useEffect(() => {
    if (boxWidth < 40) return;
    let cancelled = false;
    const visibleCanvas = canvasRef.current;
    setRendered(false);
    void renderTargetImage(doc, target, { width: fitW * MAX_ZOOM, fullPage })
      .then((res) => {
        if (cancelled || !visibleCanvas) return;
        visibleCanvas.width = res.canvas.width;
        visibleCanvas.height = res.canvas.height;
        const ctx = visibleCanvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, visibleCanvas.width, visibleCanvas.height);
        ctx.drawImage(res.canvas, 0, 0);
        setRendered(true);
      })
      .catch((err: unknown) => {
        const name = (err as { name?: string } | null)?.name;
        if (!cancelled && name !== "RenderingCancelledException") console.error(err);
      });
    return () => {
      cancelled = true;
    };
  }, [boxWidth, doc, target, fullPage, fitW, fitH]);

  // Reset view when the card changes size or switches whole-page mode.
  useEffect(() => {
    setZoom(1);
    setScroll({ x: 0.5, y: 0.5 });
  }, [boxWidth, fullPage]);

  const changeZoom = (delta: number) => {
    const next = clamp(Math.round((zoom + delta) * 100) / 100, 1, MAX_ZOOM);
    setZoom(next);
    if (next <= 1) setScroll({ x: 0.5, y: 0.5 });
  };

  /* ---------------- dragging the image itself ---------------- */

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    if ((e.target as HTMLElement).closest(".pin-zoom, .pin-scroll")) return;
    dragRef.current = {
      kind: "image",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      sx: scroll.x,
      sy: scroll.y,
    };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.kind !== "image" || d.pointerId !== e.pointerId) return;
    setScroll((prev) => ({
      x: overX > 0 ? clamp(d.sx - (e.clientX - d.startX) / overX, 0, 1) : prev.x,
      y: overY > 0 ? clamp(d.sy - (e.clientY - d.startY) / overY, 0, 1) : prev.y,
    }));
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.kind !== "image" || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  /* ---------------- dragging the slider thumbs ---------------- */

  const startThumbDrag =
    (kind: "h" | "v") => (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      dragRef.current = {
        kind,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        sx: scroll.x,
        sy: scroll.y,
      };
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };

  const moveThumbDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.kind === "image" || d.pointerId !== e.pointerId) return;
    if (d.kind === "h") {
      const travel = Math.max(1, trackW - thumbW);
      setScroll((prev) => ({
        x: clamp(d.sx + (e.clientX - d.startX) / travel, 0, 1),
        y: prev.y,
      }));
    } else {
      const travel = Math.max(1, trackH - thumbH);
      setScroll((prev) => ({
        x: prev.x,
        y: clamp(d.sy + (e.clientY - d.startY) / travel, 0, 1),
      }));
    }
  };

  const endThumbDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  /** Clicking the empty part of a track jumps there (center of thumb under cursor). */
  const jumpScroll = (kind: "h" | "v") => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    if (kind === "h") {
      const travel = Math.max(1, trackW - thumbW);
      const x = clamp((e.clientX - rect.left - thumbW / 2) / travel, 0, 1);
      setScroll((prev) => ({ x, y: prev.y }));
    } else {
      const travel = Math.max(1, trackH - thumbH);
      const y = clamp((e.clientY - rect.top - thumbH / 2) / travel, 0, 1);
      setScroll((prev) => ({ x: prev.x, y }));
    }
  };

  return (
    <article
      id={`pin-${target.id}`}
      className={`pin-card ${active ? "active" : ""}`}
      data-testid="pin-card"
      data-pin-label={target.label}
      data-crop={JSON.stringify(target.crop)}
      onMouseDown={() => onActivate(target.id)}
    >
      <header className="pin-head">
        <span className={`kind-badge kind-${target.kind}`}>{KIND_LABEL[target.kind]}</span>
        <h3 className="pin-title" data-testid="pin-title">
          {target.raw}
        </h3>
        <span className="pin-meta">
          第 {target.page + 1} 页 · {SOURCE_LABEL[target.source]}
        </span>
        <div className="pin-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => onOpenPage(target)}
            title="在主阅读区定位到这一页"
          >
            原页
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setFullPage((v) => !v)}
            title="切换整页 / 只显示图"
          >
            {fullPage ? "只显示图" : "整页"}
          </button>
          <button
            type="button"
            className="icon-btn close"
            onClick={() => onRemove(target.id)}
            title="移除"
            aria-label={`移除 ${target.raw}`}
          >
            ×
          </button>
        </div>
      </header>
      <div
        className={`pin-body ${zoom > 1 ? "zoomed" : ""} ${dragging ? "dragging" : ""}`}
        ref={bodyRef}
        style={{ height: fitH }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {!rendered && <div className="pin-loading">正在渲染…</div>}
        <canvas
          ref={canvasRef}
          className="pin-canvas"
          style={{
            width: `${contentW}px`,
            height: `${contentH}px`,
            transform: `translate(-50%, -50%) translate(${panX}px, ${panY}px)`,
            opacity: rendered ? 1 : 0,
          }}
        />
        <div className="pin-zoom" aria-label="图片缩放">
          <button
            type="button"
            className="pin-zoom-btn"
            aria-label="放大图片"
            title="放大"
            onClick={() => changeZoom(ZOOM_STEP)}
            disabled={zoom >= MAX_ZOOM}
          >
            +
          </button>
          <button
            type="button"
            className="pin-zoom-btn"
            aria-label="缩小图片"
            title="缩小"
            onClick={() => changeZoom(-ZOOM_STEP)}
            disabled={zoom <= 1}
          >
            −
          </button>
        </div>
        {zoom > 1 && (
          <>
            <div className="pin-scroll pin-hscroll" onPointerDown={jumpScroll("h")}>
              <div
                className="pin-hscroll-thumb"
                role="slider"
                aria-label="水平拖动查看"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(scroll.x * 100)}
                style={{ left: thumbLeft, width: thumbW }}
                onPointerDown={startThumbDrag("h")}
                onPointerMove={moveThumbDrag}
                onPointerUp={endThumbDrag}
                onPointerCancel={endThumbDrag}
              />
            </div>
            <div className="pin-scroll pin-vscroll" onPointerDown={jumpScroll("v")}>
              <div
                className="pin-vscroll-thumb"
                role="slider"
                aria-label="垂直拖动查看"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(scroll.y * 100)}
                style={{ top: thumbTop, height: thumbH }}
                onPointerDown={startThumbDrag("v")}
                onPointerMove={moveThumbDrag}
                onPointerUp={endThumbDrag}
                onPointerCancel={endThumbDrag}
              />
            </div>
          </>
        )}
      </div>
      {target.caption && <p className="pin-caption">{target.caption}</p>}
    </article>
  );
}
