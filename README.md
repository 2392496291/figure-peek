# figure-peek

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-4d6bfe">
  <img alt="Live on Vercel" src="https://img.shields.io/badge/live-figure--peek.vercel.app-000000?logo=vercel">
  <img alt="PDF.js 5.7" src="https://img.shields.io/badge/PDF.js-5.7-2c7a7b">
  <br /><br />
  <a href="https://github.com/2392496291/figure-peek"><img src="https://img.shields.io/github/stars/2392496291/figure-peek?style=social" alt="GitHub stars"></a>
</p>

English | [中文](README.zh.md)

**FigurePeek (图旁)** is a browser-based PDF reading companion. Click a reference such as **图 3**, **Figure 2**, **表 1** or **Eq. (3)** in the text and the corresponding figure, table or equation is pinned in a side panel next to the page. Zoom it with the +/− buttons, pan it with the sliders or by dragging, and keep reading without losing your place. Everything runs locally in the browser — **the PDF is never uploaded**.

Live demo: **<https://figure-peek.vercel.app>**

---

## Screenshots

<p align="center">
  <img src="example_img/figure.png" width="1000" alt="PDF reader with the Figure 1 reference highlighted in the text and the chart pinned on the right side">
</p>

<p align="center"><em>Click <b>Figure 1</b> in the paragraph and the chart is pinned on the right — only the figure, without the page header, body text or caption baked into the crop. The caption is shown below the card.</em></p>

<table align="center">
  <tr>
    <td align="center" width="50%"><img src="example_img/zoom-pan.png" alt="Zoomed figure with a horizontal slider at the bottom and a vertical slider on the right"></td>
    <td align="center" width="50%"><img src="example_img/pins.png" alt="Several targets pinned side by side: Figure 1, Table 1, 图 2 and Eq. (3)"></td>
  </tr>
  <tr>
    <td align="center"><em>+ / − at the top-right; once zoomed, drag the bottom and side sliders or the image itself.</em></td>
    <td align="center"><em>Pin several figures, tables and equations at once — click another reference to switch.</em></td>
  </tr>
</table>

<p align="center">
  <img src="example_img/landing.png" width="1000" alt="FigurePeek landing page with file drop zone, online PDF URL input and recent reading list">
</p>

<p align="center"><em>Home: drop a PDF or paste an online PDF link. Recently read documents, last page and cached PDF bytes stay in the browser.</em></p>

## Features

- **Click a reference, see the target.** Chinese and English references are recognized: `图 3`, `图3.4（a）`, `表 1`, `公式（3）`, `式(3.8)`, `Figure 3`, `Fig. 3.4`, `Fig. S3b`, `Figure A-2`, `Table 1`, `Eq. (3)`.
- **Pinned side panel.** Clicked targets stay pinned on the right; click another reference to add/switch. Each card has **原页** (jump to the page and highlight the region) and **整页 / 只显示图**.
- **Single figure, accurately located.** The crop is the figure/table/formula itself, not the whole page:
  - PDF link annotations are preferred when present.
  - Otherwise the caption is matched and validated against the graphics next to it (body sentences such as "图 3 左侧所示…" are not mistaken for captions).
  - Bounding boxes come from embedded images **and vector drawings** (pdf.js operator list), clustered around the caption's nearest side (figures are usually above their caption, tables usually below).
  - Full-page backgrounds, tiled watermark images (the same image XObject painted ≥ 4 times, or graphics lying on top of 3+ full-width body text lines) and decorative rules are filtered out.
  - Equations are cropped to the formula line itself.
  - If no reliable graphic cluster is found, it falls back to a caption-based region; 「整页」 is always available.
- **Zoom & pan in the card.** `+ / −` at the top-right of the image (100%–400%, 50% steps). Once zoomed, a **horizontal slider at the bottom** and a **vertical slider on the right** appear; drag the thumbs, click the track, or drag the image itself. Sliders hide and the image recenters at 100%. The source is rendered at 4× the fit width so zoomed text stays sharp.
- **Reading history survives closing the tab.** The home page lists recent documents (page count, last page, time, 继续 →). Opening a document restores the **last page + in-page position + zoom + pinned cards** and shows a “已恢复上次阅读位置 · 第 N 页” toast. A 「已自动保存」 chip appears in the top bar.
  - Local PDFs are identified by SHA-256 of their bytes; online PDFs by URL.
  - PDF bytes (≤ 80 MB) are cached in IndexedDB, so local files (and reachable online PDFs) can be reopened offline after closing the browser.
  - Data stays in this browser only (IndexedDB database `figurepeek`, up to 40 documents, oldest pruned); nothing is uploaded or synced across devices.
  - The latest state is also flushed on `pagehide` / `beforeunload` / tab hide.
- **Chinese PDFs work.** pdf.js CMaps and standard fonts are copied into `public/pdfjs` before dev/build so CJK fonts decode; a separated equation number such as `… DWL (3)` is merged back onto the equation line.
- **Responsive** layout: the side panel becomes a bottom drawer on narrow screens.
- **Pure static site** — no backend, no database, no API keys, no AI/LLM calls, no account.

## How locating works

1. **Index one pass** (`buildDocIndex`): extract text lines with per-character boxes; detect citations and clickable rects; collect caption candidates (`Figure N:`, `图N`, …) with a score that rejects body sentences; collect line-end equation numbers.
2. **Resolve a click** (`locateTarget`): try PDF link annotations; then caption candidates — when several candidates match, the one with a graphic cluster next to it wins; then compute the crop:
   - equation → tight box around the line;
   - figure/table → cluster of image + vector-drawing boxes on the nearest side of the caption, with watermark/background/rule filtering; caption-based fallback if the cluster is missing or too large.
3. **Render** the target page at high resolution and copy the crop into the card canvas; the DOM only displays it (zoom via CSS + sliders).

This is deterministic rule + geometry logic — no model, no API key, no randomness.

## Quick start

```bash
npm install
npm run dev        # http://127.0.0.1:5178
```

`npm run dev` / `npm run build` automatically run `scripts/copy-pdfjs-assets.mjs` to copy pdf.js CMaps and standard fonts into `public/pdfjs/`.

```bash
npm run build      # static output in dist/
npm run preview    # preview dist/
npm test           # vitest unit tests
npm run e2e        # Playwright e2e; requires `npm run dev` in another terminal
```

Try the sample: click **用示例 PDF 试试** on the home page. `public/sample.pdf` is generated by `scripts/make_sample_pdf.py` (PyMuPDF): a bilingual handout with Figure 1, 图 2, Table 1, Eq. (3), and an internal link on “Table 1”.

## Deploy

The app is a static Vite site; `vercel.json` is ready.

**Vercel**: import the repo, framework preset Vite, build `npm run build`, output `dist`, root directory `figure-peek` if it lives inside a monorepo. Live: https://figure-peek.vercel.app (free `*.vercel.app` subdomain). Or from the CLI:

```bash
npx vercel --prod
```

**Cloudflare Pages**: connect the repo, build `npm run build`, output `dist`. No backend or environment variables are needed.

> Domain/branding: “FigurePeek” is close to the existing Zotero plugin “Figure Peek 图窗”; rename before a wider launch if needed (e.g. 图旁 / PeekFig / SideFig). `peekfig.com` and `sidefig.com` were unregistered in a recent whois check.

## Reuse in StudyMap

`src/figpeek/` is the reusable module (the rest is a standalone shell):

```
src/figpeek/
  types.ts        CitationRef / TargetInfo / PinnedTarget
  geometry.ts     rectangle helpers
  text.ts         pdf.js text items -> lines + per-char boxes; column split; equation-number merge
  citations.ts    Chinese/English reference regex + normalization + clickable rects
  captions.ts     caption headline scoring; equation number at line end
  index.ts        buildDocIndex(): lines, refsByPage, caption candidates
  locate.ts       createLocator() + locateTarget(): target page + tight crop
  preview.ts      renderTargetImage(): crop render to canvas
  history.ts      IndexedDB records, cached PDF bytes, fingerprints
  PageView.tsx, TargetPreview.tsx, PdfReader.tsx, pdfjs.ts, BrandMark.tsx
```

To embed in StudyMap's PDF preview (Next.js): reuse `buildDocIndex` to draw clickable reference rects over existing PDF.js pages; on click run `locateTarget`, keep `TargetInfo` in a pins state and render `TargetPreview`; references in AI-generated notes can use the same `citations` rules and `locateTarget`; persistence can use `history.ts` as-is or StudyMap's backend per account.

## Project layout

```
apps? no — single Vite app
src/                App shell + figpeek module
public/sample.pdf   generated demo handout
public/pdfjs/       generated pdf.js cmaps/fonts (gitignored)
scripts/            copy-pdfjs-assets, make_sample_pdf, e2e, capture-screenshots
tests/              citations, captions, text-line unit tests
example_img/        README screenshots
```

## Tests

- `tests/citations.test.ts` — reference detection (Chinese/English/full-width/supplementary/sub-figures), normalization, caption vs body scoring, equation-end detection.
- `tests/text.test.ts` — line building, equation-number merge, two-column split.
- `scripts/e2e.cjs` — real browser smoke test: sample PDF → 22 references / 6 targets; pin Figure 1, Table 1, 图 2, Eq. (3); scroll to page 5 → home → 继续 restores position and pins; full page reload → history persists and cached bytes reopen; local file upload → history → restore; online PDF URL → history. Screenshots for docs: `scripts/capture-screenshots.cjs`.

## Limitations

- Scanned PDFs (no text layer) are not supported (would need OCR).
- Cross-page figures/tables (caption on one page, table on the next) are not located; they fall back to a caption-based approximation — use 「整页」.
- Unusual layouts / vector-only figures without usable bounding boxes can still crop too large or too small — use 「整页」.
- Online PDF links must be readable by the browser (no CORS restriction); otherwise download and drag the file in.
- **Arbitrary web articles** (blogs, news, WeChat) are not supported as reading sources or for reading-position memory; a web page cannot read other sites' content (CORS). That would need a browser extension or a read-later import flow.
- Pages rotated 90°/270° and vertical writing are not specially handled.
- Text extraction needs the pdf.js CMaps bundled (`public/pdfjs`); the build script handles this, but a bare `dist/` copied without running the build would miss them.

## License

[MIT](LICENSE). Third-party components and inspiration: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

- pdf.js (Apache-2.0), React (MIT), Vite/TypeScript/Vitest/Playwright (dev).
- Thanks to [RefPin](https://github.com/Kaiserunix/RefPin), [Galley](https://github.com/turbanisch/galley) and [Zotero Figure Peek](https://github.com/williamjasmine211-netizen/zotero-figure-peek) for showing what this interaction can look like; no code was copied from them.
