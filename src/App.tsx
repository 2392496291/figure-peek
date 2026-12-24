import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEvent, FormEvent } from "react";
import { documentParams, getDocument, type PDFDocumentProxy } from "./figpeek/pdfjs";
import { PdfReader } from "./figpeek/PdfReader";
import { BrandMark } from "./figpeek/BrandMark";
import {
  deleteDoc,
  fingerprint,
  formatAgo,
  getDoc,
  getFile,
  listDocs,
  type DocMeta,
  type DocRecord,
} from "./figpeek/history";

interface LoadedDoc {
  key: number;
  doc: PDFDocumentProxy;
  meta: DocMeta;
  fileData: ArrayBuffer | null;
  restore: DocRecord | null;
}

export default function App() {
  const [loaded, setLoaded] = useState<LoadedDoc | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [docs, setDocs] = useState<DocRecord[]>([]);
  const [urlInput, setUrlInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const loadedRef = useRef<LoadedDoc | null>(null);
  const dragDepth = useRef(0);
  const openSeq = useRef(0);

  const refreshDocs = useCallback(async () => {
    setDocs(await listDocs());
  }, []);

  // Refresh the "recently read" list when we are on the landing page (after
  // the reader had a moment to flush its position to IndexedDB).
  useEffect(() => {
    if (loaded) return;
    const t = window.setTimeout(() => void refreshDocs(), 220);
    return () => window.clearTimeout(t);
  }, [loaded, refreshDocs]);

  const openPdf = useCallback(
    async (data: ArrayBuffer, meta: DocMeta, fileData: ArrayBuffer | null) => {
      setError(null);
      setOpening(meta.name);
      try {
        const restore = await getDoc(meta.id);
        // Keep our own copy for IndexedDB: pdf.js may transfer `data` to its worker.
        const storeCopy = fileData ? fileData.slice(0) : null;
        const task = getDocument(documentParams(new Uint8Array(data)));
        let doc: PDFDocumentProxy;
        try {
          doc = await task.promise;
        } catch (err) {
          void task.destroy();
          throw err;
        }
        const prev = loadedRef.current;
        const next: LoadedDoc = {
          key: ++openSeq.current,
          doc,
          meta,
          fileData: storeCopy,
          restore,
        };
        loadedRef.current = next;
        setLoaded(next);
        if (prev && prev.doc !== next.doc) {
          window.setTimeout(() => void prev.doc.destroy().catch(() => undefined), 0);
        }
      } catch (err) {
        setError(err instanceof Error ? `无法打开这个 PDF：${err.message}` : "无法打开这个 PDF。");
      } finally {
        setOpening(null);
      }
    },
    [],
  );

  const openFile = useCallback(
    async (file: File) => {
      if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
        setError("请选择 PDF 文件。");
        return;
      }
      try {
        const data = await file.arrayBuffer();
        const id = await fingerprint(data);
        await openPdf(data, { id, name: file.name, kind: "local", size: data.byteLength }, data);
      } catch {
        setError("读取文件失败。");
      }
    },
    [openPdf],
  );

  const openSample = useCallback(async () => {
    setError(null);
    try {
      const abs = new URL(`${import.meta.env.BASE_URL}sample.pdf`, window.location.href).href;
      const res = await fetch(abs);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.arrayBuffer();
      await openPdf(
        data,
        { id: `url:${abs}`, name: "示例课件", kind: "url", url: abs, size: data.byteLength },
        data,
      );
    } catch (err) {
      setError(err instanceof Error ? `示例 PDF 加载失败：${err.message}` : "示例 PDF 加载失败。");
    }
  }, [openPdf]);

  const openUrl = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      let url: URL;
      try {
        url = new URL(text);
      } catch {
        setError("请输入有效的 PDF 链接（以 https:// 开头）。");
        return;
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        setError("只支持 http / https 链接。");
        return;
      }
      url.hash = "";
      setError(null);
      setOpening(url.href);
      try {
        let res: Response;
        try {
          res = await fetch(url.href);
        } catch {
          throw new Error("浏览器读不到这个链接（可能是跨域限制），可以先把 PDF 下载到本地再拖进来");
        }
        if (!res.ok) throw new Error(`服务器返回 HTTP ${res.status}`);
        const data = await res.arrayBuffer();
        const rawName =
          decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "") ||
          `${url.hostname}.pdf`;
        const name = rawName.toLowerCase().endsWith(".pdf") ? rawName : `${rawName}.pdf`;
        setUrlInput("");
        await openPdf(
          data,
          { id: `url:${url.href}`, name, kind: "url", url: url.href, size: data.byteLength },
          data,
        );
      } catch (err) {
        setError(err instanceof Error ? `无法打开链接：${err.message}` : "无法打开这个链接。");
      } finally {
        setOpening(null);
      }
    },
    [openPdf],
  );

  const openRecord = useCallback(
    async (rec: DocRecord) => {
      setError(null);
      const meta: DocMeta = {
        id: rec.id,
        name: rec.name,
        kind: rec.kind,
        url: rec.url,
        size: rec.size,
      };
      if (rec.fileStored) {
        const data = await getFile(rec.id);
        if (data) {
          await openPdf(data, meta, null);
          return;
        }
      }
      if (rec.kind === "url" && rec.url) {
        setOpening(rec.name);
        try {
          const res = await fetch(rec.url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.arrayBuffer();
          await openPdf(data, meta, data);
        } catch (err) {
          setError(
            err instanceof Error ? `无法重新打开「${rec.name}」：${err.message}` : "无法重新打开这个文件。",
          );
        } finally {
          setOpening(null);
        }
        return;
      }
      setError(`「${rec.name}」的本地缓存已经不在了，请重新把这份 PDF 拖进来，会自动接着上次的位置。`);
    },
    [openPdf],
  );

  const removeHistory = useCallback(
    async (rec: DocRecord) => {
      if (!window.confirm(`删除「${rec.name}」的阅读记录？缓存的 PDF 也会一并删除。`)) return;
      await deleteDoc(rec.id);
      await refreshDocs();
    },
    [refreshDocs],
  );

  const goHome = useCallback(() => {
    const prev = loadedRef.current;
    loadedRef.current = null;
    setLoaded(null);
    if (prev) window.setTimeout(() => void prev.doc.destroy().catch(() => undefined), 0);
  }, []);

  const pick = () => inputRef.current?.click();

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) {
      dragDepth.current += 1;
      setDragOver(true);
    }
  };
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void openFile(f);
  };

  const onUrlSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void openUrl(urlInput);
  };

  return (
    <div
      className="app"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void openFile(f);
        }}
      />
      {error && (
        <div className="app-error" role="alert">
          {error}
        </div>
      )}
      {opening && (
        <div className="opening-overlay">
          <div className="spinner" />
          <p>正在打开「{opening}」…</p>
        </div>
      )}
      {dragOver && (
        <div className="drop-overlay">
          <div>松手打开 PDF</div>
        </div>
      )}

      {loaded ? (
        <PdfReader
          key={loaded.key}
          doc={loaded.doc}
          meta={loaded.meta}
          fileData={loaded.fileData}
          restore={loaded.restore}
          onPickFile={pick}
          onHome={goHome}
        />
      ) : (
        <main className="landing">
          <div className="landing-top">
            <div className="brand">
              <BrandMark size={28} />
              <span className="brand-name">图旁</span>
              <span className="brand-en">FigurePeek</span>
            </div>
          </div>

          <section className="hero">
            <div className="hero-badge">PDF 图表侧边预览 · 独立模块</div>
            <h1>
              读 PDF 时，
              <br />
              <span className="hl">「如图 3」</span>就该在<span className="hl">旁边</span>。
            </h1>
            <p className="hero-sub">
              点击正文里的「图 3 / Figure 3 / 表 1 / Eq. (3)」，对应的图、表或公式固定在右侧出现。
              <br />
              不用再往下翻，也不会弄丢正在读的那一段。
            </p>

            <div className="dropzone">
              <div className="dz-icon" aria-hidden="true">
                <svg width="46" height="46" viewBox="0 0 48 48" fill="none">
                  <rect x="9" y="5" width="26" height="36" rx="4" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.5" />
                  <rect x="14" y="11" width="15" height="3" rx="1.5" fill="#d97706" />
                  <rect x="14" y="18" width="10" height="2" rx="1" fill="#d6d3d1" />
                  <rect x="14" y="23" width="12" height="2" rx="1" fill="#d6d3d1" />
                  <rect x="14" y="28" width="9" height="7" rx="1.5" fill="#f59e0b" />
                  <circle cx="35" cy="33" r="6.5" fill="#fff" stroke="#1c1917" strokeWidth="2" />
                  <path d="M40 38l4 4" stroke="#1c1917" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </div>
              <button type="button" className="btn-primary" onClick={pick}>
                选择 PDF 文件
              </button>
              <span className="dz-or">或把 PDF 拖到这个页面</span>
              <button type="button" className="btn-link" onClick={() => void openSample()}>
                没有文件？用示例 PDF 试试 →
              </button>
            </div>

            <div className="link-open">
              <form className="url-row" onSubmit={onUrlSubmit}>
                <input
                  className="url-input"
                  type="url"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="或粘贴在线 PDF 链接（https://…）"
                  aria-label="在线 PDF 链接"
                />
                <button type="submit" className="btn-ghost" disabled={!urlInput.trim()}>
                  打开链接
                </button>
              </form>
              <span className="link-hint">在线 PDF 由服务器直接提供，浏览器才能读取；部分站点有跨域限制，可先下载再拖入。</span>
            </div>

            <ul className="hero-points">
              <li>
                <strong>点图号即出图</strong>
                <span>自动识别中英文图、表、公式引用</span>
              </li>
              <li>
                <strong>侧边固定</strong>
                <span>可同时钉多张，正文位置不动</span>
              </li>
              <li>
                <strong>关了也在</strong>
                <span>阅读位置、缩放和图钉存在本机浏览器</span>
              </li>
            </ul>

            {docs.length > 0 && (
              <section className="history" aria-label="最近阅读">
                <div className="history-head">
                  <h2>最近阅读</h2>
                  <span>保存在本机浏览器 · 关掉页面也能接着读</span>
                </div>
                <ul className="history-list">
                  {docs.map((d) => (
                    <li key={d.id} className="history-item">
                      <button type="button" className="history-open" onClick={() => void openRecord(d)}>
                        <span className="history-icon" aria-hidden="true">
                          PDF
                        </span>
                        <span className="history-main">
                          <span className="history-name">{d.name}</span>
                          <span className="history-meta">
                            {d.numPages} 页 · 读到第 {Math.min(d.lastPage + 1, Math.max(d.numPages, 1))} 页 ·{" "}
                            {formatAgo(d.lastReadAt)}
                            {d.kind === "local" && !d.fileStored ? " · 文件未缓存" : ""}
                          </span>
                        </span>
                        <span className="history-go">继续 →</span>
                      </button>
                      <button
                        type="button"
                        className="history-del"
                        aria-label={`删除「${d.name}」的记录`}
                        title="删除阅读记录"
                        onClick={() => void removeHistory(d)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <p className="landing-note">
              支持带文字层的 PDF（扫描件需先 OCR）。阅读记录与缓存的 PDF 只保存在当前浏览器（IndexedDB），不会上传；清除浏览器数据或换设备后不保留。
            </p>
          </section>
        </main>
      )}
    </div>
  );
}
