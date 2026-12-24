# figure-peek · 图旁

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-4d6bfe">
  <img alt="Live on Vercel" src="https://img.shields.io/badge/live-figure--peek.vercel.app-000000?logo=vercel">
  <img alt="PDF.js 5.7" src="https://img.shields.io/badge/PDF.js-5.7-2c7a7b">
  <br /><br />
  <a href="https://github.com/2392496291/figure-peek"><img src="https://img.shields.io/github/stars/2392496291/figure-peek?style=social" alt="GitHub stars"></a>
</p>

[English](README.md) | 中文

**图旁 FigurePeek** 是一个在浏览器里陪读 PDF 的小工具：正文里出现「图 3 / Figure 2 / 表 1 / Eq. (3)」时，点一下，对应的图、表或公式就固定在右侧，**不用往下翻、不会弄丢正在读的那一段**。图可以在卡片里放大缩小、用底部和侧边滑块拖动看细节。**全程浏览器本地处理，PDF 不上传。**

线上地址：**<https://figure-peek.vercel.app>**

---

## 效果截图

<p align="center">
  <img src="example_img/figure.png" width="1000" alt="左侧 PDF 正文高亮「Figure 1」，右侧固定显示裁剪后的图表">
</p>

<p align="center"><em>点正文里的 <b>Figure 1</b>，右侧只固定这张图本身（不含页眉、标题、正文、图注）；图注单独显示在卡片下方。</em></p>

<table align="center">
  <tr>
    <td align="center" width="50%"><img src="example_img/zoom-pan.png" alt="放大后底部和右侧出现滑块"></td>
    <td align="center" width="50%"><img src="example_img/pins.png" alt="同时固定 Figure 1、Table 1、图 2、Eq. (3) 四张卡片"></td>
  </tr>
  <tr>
    <td align="center"><em>右上角 +/− 缩放；放大后拖底部/侧边滑块，或直接拖图片查看细节。</em></td>
    <td align="center"><em>可以同时固定多张图/表/公式；点另一个图号切换。</em></td>
  </tr>
</table>

<p align="center">
  <img src="example_img/landing.png" width="1000" alt="首页：拖入 PDF、粘贴在线 PDF 链接、最近阅读列表">
</p>

<p align="center"><em>首页：拖入或选择 PDF、粘贴在线 PDF 链接；最近阅读会记住上次页码，并缓存 PDF 字节。</em></p>

## 功能

- **点图号即出图**：识别中英文引用 `图 3`、`图3.4（a）`、`表 1`、`公式（3）`、`式(3.8)`、`Figure 3`、`Fig. 3.4`、`Fig. S3b`、`Figure A-2`、`Table 1`、`Eq. (3)`。
- **侧边固定**：点过的目标固定在右侧，可连续点多个对比；卡片有「原页」（跳回正文并高亮区域）、「整页 / 只显示图」、移除。
- **只显示单个图/表/公式，并尽量定位准确**：
  - 有 PDF 内部链接注解时优先用链接；
  - 否则匹配图注，并用附近图形验证（避免把「图 3 左侧所示…」这类正文当图注）；
  - 边界框来自嵌入**图片 + 矢量绘图**（pdf.js operator list），从图注最近的一侧（图通常在图注上方，表通常在图注下方）聚合；
  - 整页背景、平铺水印（同一图片 XObject 出现 ≥4 次，或压在 3 行以上通栏正文上的图形）、装饰分隔线会被过滤；
  - 公式只裁剪公式那一行；
  - 找不到可靠图形簇时退回按图注区域估算，「整页」可随时兜底。
- **卡片内缩放/拖动**：右上角「＋ / －」（100%–400%，每次 ±50%）；放大后**底部出现横向滑块、右侧出现纵向滑块**，拖滑块、点滑轨或直接按住图片拖动都行；缩回 100% 滑块隐藏并回正。源图按 4 倍宽度渲染，放大后依然清晰。
- **阅读记录关了也在**：首页列出最近阅读（页数、读到第几页、时间、继续 →）；打开文档自动恢复**上次页码 + 页内位置 + 缩放 + 已固定的图**，并提示“已恢复上次阅读位置 · 第 N 页”；顶栏显示「已自动保存」。
  - 本地 PDF 按文件 SHA-256 识别，在线 PDF 按 URL 识别；
  - PDF 原始字节缓存进 IndexedDB（≤80MB），关掉浏览器后本地文件（和仍可访问的在线 PDF）可离线重开；
  - 数据只在本机当前浏览器（`figurepeek` 库，最多 40 条，超出淘汰最旧），不上传、不跨设备；
  - 关闭标签/隐藏页面时也会落盘。
- **中文 PDF 正常提取**：构建前会把 pdf.js 的 CMaps 和标准字体拷到 `public/pdfjs`；行尾公式编号（如 `… DWL (3)`）被分开时会自动合并回公式行。
- **响应式**：窄屏时侧边栏变底部抽屉。
- **纯静态站点**：无后端、无数据库、无 API Key、无 AI/大模型调用、无需账号。

## 定位是怎么做的

1. **一次索引**（`buildDocIndex`）：提取带逐字坐标的文本行；识别引用与可点击矩形；收集图注候选（`Figure N:`、`图N` 等）并打分过滤正文句；收集行尾公式编号。
2. **点击定位**（`locateTarget`）：先试 PDF 链接注解；再匹配图注——同一图号多个候选时选“附近确实有图形簇”的那个；然后算裁剪：
   - 公式 → 紧贴那一行；
   - 图/表 → 图注最近一侧的图片+矢量图边界框聚合，过滤水印/背景/分隔线；找不到或范围过大则按图注区域兜底。
3. **渲染**：目标页按高分辨率渲染后裁出区域到卡片 canvas；缩放/平移只是 CSS + 滑块状态。

全部是确定性规则 + 几何计算，不用模型、不用 API Key。

## 本地运行

```bash
npm install
npm run dev        # http://127.0.0.1:5178
```

`npm run dev` / `npm run build` 前会自动执行 `scripts/copy-pdfjs-assets.mjs`，把 pdf.js 的 CMaps 与标准字体拷进 `public/pdfjs/`。

```bash
npm run build      # 输出 dist/（纯静态）
npm run preview    # 预览 dist
npm test           # 单元测试（vitest）
npm run e2e        # Playwright 冒烟（需另开终端跑 npm run dev）
```

示例：首页点「用示例 PDF 试试」。`public/sample.pdf` 由 `scripts/make_sample_pdf.py`（PyMuPDF）生成，是自制的双语音讲义，含图1、图2、表1、公式(3)，并在 “Table 1” 上放了内部链接。

## 部署

纯静态站，`vercel.json` 已配好。

**Vercel**：导入仓库，Framework Preset 选 Vite，Build `npm run build`，Output `dist`（若放在 monorepo 里 Root 指向 `figure-peek`）。当前线上：<https://figure-peek.vercel.app>（免费子域）。或用 CLI：

```bash
npx vercel --prod
```

**Cloudflare Pages**：连仓库，Build `npm run build`，Output `dist`。无需后端、无需环境变量。

> 品牌说明：「FigurePeek」和已有 Zotero 插件「Figure Peek 图窗」有点接近，对外大规模发布前建议改名（如 图旁 / PeekFig / SideFig）；`peekfig.com`、`sidefig.com` 最近 whois 查是未注册。

## 接入 StudyMap

`src/figpeek/` 是可复用模块（其余是独立外壳）：

```
src/figpeek/
  types.ts        CitationRef / TargetInfo / PinnedTarget
  geometry.ts     矩形工具
  text.ts         pdf.js 文本层 → 行 + 逐字坐标；跨列拆分；公式编号合并
  citations.ts    中英文引用识别 + 归一化 + 可点击矩形
  captions.ts     图注标题打分、行尾公式编号
  index.ts        buildDocIndex()：行、refsByPage、图注候选
  locate.ts       createLocator() + locateTarget()：目标页 + 紧裁剪
  preview.ts      renderTargetImage()：裁剪区域渲染到 canvas
  history.ts      IndexedDB 记录、PDF 字节缓存、指纹
  PageView.tsx、TargetPreview.tsx、PdfReader.tsx、pdfjs.ts、BrandMark.tsx
```

并入 StudyMap 的 PDF 预览（Next.js）时：用 `buildDocIndex` 在已有 pdf.js 页面上画可点引用层；点击后 `locateTarget` 得到 `TargetInfo` 放进 pins 状态，用 `TargetPreview` 渲染；AI 笔记里的「如图3」可用同一套 `citations` 规则 + `locateTarget`；持久化可直接用 `history.ts` 或改用 StudyMap 后端按账号保存。

## 目录

```
src/                App 外壳 + figpeek 模块
public/sample.pdf   自制的示例讲义
public/pdfjs/       生成的 pdf.js cmaps/fonts（已 gitignore）
scripts/            copy-pdfjs-assets、make_sample_pdf、e2e、capture-screenshots
tests/              引用识别、图注评分、文本行单元测试
example_img/        README 截图
```

## 测试

- `tests/citations.test.ts`：中英文/全角/补充材料/子图引用识别、归一化、图注 vs 正文评分、公式编号识别。
- `tests/text.test.ts`：文本行构建、公式编号合并、双栏拆分。
- `scripts/e2e.cjs`：真实浏览器冒烟——示例 PDF 识别 22 处引用/6 个目标；固定 Figure 1、Table 1、图 2、Eq. (3)；滚到第 5 页 → 首页 → 继续恢复页码和图钉；整页刷新后记录仍在、缓存字节可离线重开；本地文件上传 → 历史 → 恢复；在线 PDF 链接 → 历史。文档截图用 `scripts/capture-screenshots.cjs` 生成。

## 已知限制

- 扫描件（无文字层）不支持（需要 OCR）。
- 跨页图/跨页表（图注在一页、图/表在下一页）暂不定位，退回按图注区域估算；可用「整页」查看。
- 图注位置异常、纯矢量且无可用边界框时可能裁剪偏大/偏小；可用「整页」。
- 在线 PDF 链接要求服务器允许浏览器直接读取（无 CORS 限制），否则先下载再拖入。
- **任意网页文章**（公众号/博客/新闻）不支持作为阅读来源，也不支持其阅读位置；纯网页无法跨站点读取内容（CORS），需要浏览器扩展或读后导入流程。
- 旋转 90°/270° 页面、竖排文字未专门处理。
- 文本提取依赖随构建拷贝的 pdf.js CMaps（`public/pdfjs`）；手工直接拷 `dist/` 时不要漏掉。

## 许可

[MIT](LICENSE)。第三方组件与致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

- 运行时：pdf.js（Apache-2.0）、React（MIT）；开发：Vite / TypeScript / Vitest / Playwright。
- 致谢 [RefPin](https://github.com/Kaiserunix/RefPin)、[Galley](https://github.com/turbanisch/galley)、[Zotero Figure Peek](https://github.com/williamjasmine211-netizen/zotero-figure-peek) 提供了交互灵感；未拷贝其代码。
