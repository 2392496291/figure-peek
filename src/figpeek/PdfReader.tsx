import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "./pdfjs";
import { buildDocIndex, type DocIndex } from "./index";
import { createLocator, locateTarget, type Locator } from "./locate";
import { PageView } from "./PageView";
import { TargetPreview } from "./TargetPreview";
import { BrandMark } from "./BrandMark";
import type { CitationRef, PinnedTarget, Rect, TargetInfo } from "./types";
import { clamp } from "./geometry";
import { saveDocument, type DocMeta, type DocRecord } from "./history";

interface Props {
  doc: PDFDocumentProxy;
  meta: DocMeta;
  /** PDF bytes to cache on first open (already-cached opens pass null). */
  fileData: ArrayBuffer | null;
  /** Previous reading record (position, zoom, pins), if this document was seen before. */
  restore: DocRecord | null;
  onPickFile: () => void;
  onHome: () => void;
}

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.8;

export function PdfReader({ doc, meta, fileData, restore, onPickFile, onHome }: Props) {
  const [index, setIndex] = useState<DocIndex | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>({
    done: 0,
    total: doc.numPages,
  });
  const [indexError, setIndexError] = useState<string | null>(null);
  const [pins, setPins] = useState<PinnedTarget[]>(restore?.pins ?? []);
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [activeRefId, setActiveRefId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(restore?.zoom ?? 1);
  const [viewerWidth, setViewerWidth] = useState(0);
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null);
  const [flash, setFlash] = useState<{ page: number; rect: Rect; key: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const locatorRef = useRef<Locator | null>(null);
  const pageEls = useRef(new Map<number, HTMLDivElement>());
  const toastTimer = useRef<number | null>(null);

  // Persistence state
  const indexRef = useRef<DocIndex | null>(null);
  const zoomRef = useRef(restore?.zoom ?? 1);
  const pinsRef = useRef<PinnedTarget[]>(restore?.pins ?? []);
  const positionRef = useRef({
    page: restore ? restore.lastPage : 0,
    fraction: restore ? restore.pageFraction : 0,
  });
  const hydratedRef = useRef(false);
  const fileStoredRef = useRef(restore?.fileStored ?? false);
  const fileDataRef = useRef<ArrayBuffer | null>(fileData);
  const persistTimer = useRef<number | null>(null);

  const showToast = useCallback((text: string) => {
    setToast({ text, key: Date.now() });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const persistNow = useCallback(() => {
    const idx = indexRef.current;
    if (!idx) return;
    const record: DocRecord = {
      ...meta,
      numPages: idx.pageSizes.length,
      lastReadAt: Date.now(),
      lastPage: positionRef.current.page,
      pageFraction: positionRef.current.fraction,
      zoom: zoomRef.current,
      pins: pinsRef.current,
      fileStored: fileStoredRef.current,
    };
    void saveDocument(record, null)
      .then((saved) => {
        if (saved.fileStored !== fileStoredRef.current) fileStoredRef.current = saved.fileStored;
        setSavedAt(Date.now());
      })
      .catch(() => undefined);
  }, [meta]);

  const schedulePersist = useCallback(() => {
    if (persistTimer.current) window.clearTimeout(persistTimer.current);
    persistTimer.current = window.setTimeout(() => {
      persistTimer.current = null;
      persistNow();
    }, 450);
  }, [persistNow]);

  // Build the caption / citation index once per document.
  useEffect(() => {
    let cancelled = false;
    setProgress({ done: 0, total: doc.numPages });
    buildDocIndex(doc, (done, total) => {
      if (!cancelled) setProgress({ done, total });
    })
      .then((idx) => {
        if (cancelled) return;
        locatorRef.current = createLocator(doc, idx);
        indexRef.current = idx;
        setIndex(idx);
        setProgress(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setProgress(null);
        setIndexError(err instanceof Error ? err.message : "PDF 文字读取失败");
      });
    return () => {
      cancelled = true;
    };
  }, [doc]);

  // Measure the available reading width (and react to window resizes).
  useEffect(() => {
    if (!scrollEl) return;
    const compute = () => {
      const w = clamp(scrollEl.clientWidth - 48, 320, 840);
      setViewerWidth(w);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [scrollEl]);

  // First save after the index is ready: write metadata + cache the PDF bytes.
  useEffect(() => {
    if (!index) return;
    let cancelled = false;
    const record: DocRecord = {
      ...meta,
      numPages: index.pageSizes.length,
      lastReadAt: Date.now(),
      lastPage: positionRef.current.page,
      pageFraction: positionRef.current.fraction,
      zoom: zoomRef.current,
      pins: pinsRef.current,
      fileStored: fileStoredRef.current,
    };
    void saveDocument(record, fileDataRef.current)
      .then((saved) => {
        if (cancelled) return;
        fileStoredRef.current = saved.fileStored;
        fileDataRef.current = null;
        setSavedAt(Date.now());
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [index, meta]);

  useEffect(() => {
    pinsRef.current = pins;
    zoomRef.current = zoom;
    if (hydratedRef.current && indexRef.current) schedulePersist();
  }, [pins, zoom, schedulePersist]);

  // Restore the last reading position after the pages have been laid out.
  useEffect(() => {
    if (!index || !scrollEl || viewerWidth <= 0) return;
    if (hydratedRef.current) return;
    const total = index.pageSizes.length;
    const targetPage = restore ? clamp(restore.lastPage, 0, total - 1) : 0;
    const targetFraction = restore ? clamp(restore.pageFraction, 0, 1) : 0;
    let raf = 0;
    let tries = 0;
    const apply = () => {
      const el = pageEls.current.get(targetPage);
      if (!el) {
        if (tries++ < 60) raf = requestAnimationFrame(apply);
        return;
      }
      const top =
        scrollEl.scrollTop +
        el.getBoundingClientRect().top -
        scrollEl.getBoundingClientRect().top +
        targetFraction * el.clientHeight;
      scrollEl.scrollTop = Math.max(0, top);
      positionRef.current = { page: targetPage, fraction: targetFraction };
      hydratedRef.current = true;
      if (restore && (restore.lastPage > 0 || restore.pageFraction > 0.01)) {
        showToast(`已恢复上次阅读位置 · 第 ${targetPage + 1} 页`);
      }
      schedulePersist();
    };
    raf = requestAnimationFrame(apply);
    return () => cancelAnimationFrame(raf);
  }, [index, scrollEl, viewerWidth, restore, showToast, schedulePersist]);

  // Track the reading position while scrolling.
  useEffect(() => {
    if (!scrollEl || !index) return;
    let timer = 0;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!hydratedRef.current) return;
        const viewportTop = scrollEl.getBoundingClientRect().top;
        let page = 0;
        let fraction = 0;
        for (let i = 0; i < index.pageSizes.length; i += 1) {
          const el = pageEls.current.get(i);
          if (!el) continue;
          const r = el.getBoundingClientRect();
          page = i;
          if (r.bottom > viewportTop + 4) {
            fraction = clamp((viewportTop - r.top) / Math.max(r.height, 1), 0, 1);
            break;
          }
          fraction = 1;
        }
        positionRef.current = { page, fraction };
        schedulePersist();
      }, 260);
    };
    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, [scrollEl, index, schedulePersist]);

  // Flush the latest state when the tab is hidden/closed or the component unmounts.
  useEffect(() => {
    const flush = () => persistNow();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") persistNow();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      if (persistTimer.current) {
        window.clearTimeout(persistTimer.current);
        persistTimer.current = null;
      }
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      persistNow();
    };
  }, [persistNow]);

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2400);
    return () => window.clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    if (!activePinId) return;
    const el = document.getElementById(`pin-${activePinId}`);
    if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activePinId, pins.length]);

  const cssScale = useMemo(() => {
    if (!index || viewerWidth <= 0) return 0;
    return (viewerWidth * zoom) / index.pageSizes[0].width;
  }, [index, viewerWidth, zoom]);

  const registerPage = useCallback((pageIndex: number, el: HTMLDivElement | null) => {
    if (el) pageEls.current.set(pageIndex, el);
    else pageEls.current.delete(pageIndex);
  }, []);

  const handleRefClick = useCallback(
    async (ref: CitationRef) => {
      setActiveRefId(ref.id);
      const idx = index;
      if (!idx) return;
      if (!locatorRef.current) locatorRef.current = createLocator(doc, idx);
      let target: TargetInfo | null = null;
      try {
        target = await locateTarget(ref, locatorRef.current);
      } catch {
        target = null;
      }
      if (!target) {
        showToast(`没有找到「${ref.raw}」对应的图注或链接`);
        return;
      }
      const t = target;
      setPins((prev) => {
        const found = prev.find((p) => p.id === t.id);
        if (found) {
          return prev.map((p) =>
            p.id === t.id
              ? {
                  ...p,
                  requestedBy: p.requestedBy.includes(ref.raw)
                    ? p.requestedBy
                    : [...p.requestedBy, ref.raw],
                }
              : p,
          );
        }
        return [...prev, { ...t, requestedBy: [ref.raw] }];
      });
      setActivePinId(t.id);
    },
    [doc, index, showToast],
  );

  const openInPage = useCallback((target: TargetInfo) => {
    const el = pageEls.current.get(target.page);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    setFlash({ page: target.page, rect: target.crop, key: Date.now() });
  }, []);

  const removePin = useCallback((id: string) => {
    setPins((prev) => prev.filter((p) => p.id !== id));
    setActivePinId((cur) => (cur === id ? null : cur));
  }, []);

  const zoomBy = (delta: number) => {
    setZoom((z) => {
      const next = clamp(Math.round((z + delta) * 100) / 100, MIN_ZOOM, MAX_ZOOM);
      zoomRef.current = next;
      return next;
    });
  };

  const topbar = (
    <header className="topbar">
      <div className="brand compact">
        <BrandMark size={22} />
        <span className="brand-name">图旁</span>
        <span className="brand-en">FigurePeek</span>
      </div>
      <div className="file-chip" title={meta.name}>
        {meta.name}
        <span>{doc.numPages} 页</span>
      </div>
      <div className="index-status">
        {index
          ? `已找到 ${index.referenceCount} 处引用 · ${index.targetLabelCount} 个可定位对象`
          : progress
            ? `正在索引 ${progress.done}/${progress.total} 页…`
            : ""}
      </div>
      {savedAt && (
        <span className="saved-chip" title="阅读位置、缩放和已固定的图保存在本机浏览器里，关闭页面也不会丢">
          已自动保存
        </span>
      )}
      <div className="top-right">
        <button type="button" className="btn-ghost" onClick={onHome}>
          首页
        </button>
        <div className="zoom">
          <button type="button" onClick={() => zoomBy(-0.1)} title="缩小" aria-label="缩小">
            −
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => zoomBy(0.1)} title="放大" aria-label="放大">
            +
          </button>
        </div>
        <button type="button" className="btn-ghost" onClick={onPickFile}>
          打开其他 PDF
        </button>
      </div>
    </header>
  );

  if (!index) {
    return (
      <div className="reader">
        {topbar}
        <div className="reader-loading">
          {indexError ? (
            <>
              <p className="big">读取这个 PDF 时出了问题</p>
              <p>{indexError}</p>
              <button type="button" className="btn-ghost" onClick={onPickFile}>
                换一个 PDF 试试
              </button>
            </>
          ) : (
            <>
              <div className="spinner" />
              <p className="big">正在读取文字层、建立图号索引…</p>
              {progress && (
                <p>
                  {progress.done} / {progress.total} 页
                </p>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="reader">
      {topbar}
      <main className="workspace">
        <section className="viewer-scroll" ref={setScrollEl}>
          <div className="pages" style={{ width: viewerWidth || undefined }}>
            {index.pageSizes.map((size, i) => (
              <PageView
                key={i}
                doc={doc}
                pageIndex={i}
                pageSize={size}
                cssScale={cssScale}
                refs={index.refsByPage.get(i) ?? []}
                activeRefId={activeRefId}
                flashRect={flash && flash.page === i ? flash.rect : null}
                onRefClick={handleRefClick}
                scrollRoot={scrollEl}
                registerPage={registerPage}
              />
            ))}
          </div>
        </section>

        <aside className="peek-panel">
          <div className="panel-head">
            <h2>图旁预览</h2>
            <span className="panel-count">{pins.length > 0 ? `已固定 ${pins.length} 个` : "点击正文图号"}</span>
          </div>
          <div className="panel-body">
            {pins.length === 0 ? (
              <div className="panel-empty">
                <div className="pe-icon" aria-hidden="true">
                  <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
                    <rect x="8" y="4" width="24" height="40" rx="4" fill="#e7e5e4" />
                    <rect x="13" y="10" width="14" height="3" rx="1.5" fill="#a8a29e" />
                    <rect x="13" y="17" width="10" height="2" rx="1" fill="#d6d3d1" />
                    <rect x="13" y="22" width="12" height="2" rx="1" fill="#d6d3d1" />
                    <rect x="24" y="22" width="18" height="16" rx="3" fill="#f59e0b" />
                    <path d="M28 30l3 3 5-6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <h3>图片会固定在这里</h3>
                <p>
                  点击正文里带浅黄色底纹的 <span className="kbd-sample">图 3</span>、
                  <span className="kbd-sample">Figure 2</span>、<span className="kbd-sample">表 1</span> 或{" "}
                  <span className="kbd-sample">Eq. (3)</span>，对应的图就会出现在这一侧，阅读位置不动。
                </p>
                <ul>
                  <li>可以连续点多个图号，固定在侧边对比</li>
                  <li>「原页」回到正文所在页并高亮位置</li>
                  <li>「整页」查看完整页面，找不到图注时兜底</li>
                </ul>
              </div>
            ) : (
              pins.map((p) => (
                <TargetPreview
                  key={p.id}
                  doc={doc}
                  target={p}
                  active={activePinId === p.id}
                  onActivate={setActivePinId}
                  onOpenPage={openInPage}
                  onRemove={removePin}
                />
              ))
            )}
          </div>
        </aside>
      </main>
      {toast && (
        <div className="toast" key={toast.key} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
