---
name: slide-deck-craft
description: >-
  Design, generate, polish, and audit high-craft 16:9 presentations in both
  standalone interactive HTML and native PPTX formats (including HTML-to-4K
  layered animated OOXML PPTX and editable python-pptx decks). Use when the user
  asks to create or upgrade a slide deck, defense PPT, competition pitch,
  interactive web presentation, or convert an HTML presentation into an animated
  PPTX with speaker notes and low-AI-slop editorial aesthetics. Do not use for
  Canva-hosted deck workflows, single-page posters/flyers, or pure Markdown/PDF
  reports.
---

# Slide Deck Craft (HTML + Layered Animated PPTX)

面向学术开题答辩、竞赛汇报与产品演示的**双格式（单文件交互 HTML + 原生/4K 分层动效 PPTX）高审美生成工作流**，彻底去除廉价“AI 味”模板感，兼顾跨平台零乱码放映与精准控时讲稿。

## 路线选型（先选交付格式）

| 场景 | 推荐路线 | 可复制参考 |
| :--- | :--- | :--- |
| 现场演示需丝滑交互、悬浮放大图、实时计时器、或零环境单文件打开 | **单文件交互 HTML 演示**（`1920×1080` 固定画布缩放 + 16:9 PDF 备份） | [html-deck-architecture.md](./references/html-deck-architecture.md) · [html-deck-starter.html](./examples/html-deck-starter.html) |
| 必须交 `.pptx`、要求 Windows/Mac 零缺字且保留高级渐入/擦除动效与演讲者备注 | **HTML 单一真相源 → 4K 透明分层抓图 → 原生 OOXML 动效 PPTX** | [pptx-dual-track-pipeline.md](./references/pptx-dual-track-pipeline.md) · [pptx-ooxml-assembler.py](./examples/pptx-ooxml-assembler.py) |
| 多人必须在 PowerPoint 内直接改字、调框 | **原生可编辑文本 PPTX（`python-pptx`）** | [pptx-dual-track-pipeline.md](./references/pptx-dual-track-pipeline.md) |

## 6 步高审美制作闭环

### Step 1：先锁定叙事节奏、标题纪律与视觉风格
从 [design-system-and-anti-slop.md](./references/design-system-and-anti-slop.md) 选定唯一视觉体系（**Keynote 科技极简** / **暖纸编辑风** / **高校学术模板风**），严守四条反 AI 味铁律：
1. **标题精简律**：每页主标题是**一眼读懂的短句结论**（中文 `<= 18` 字、英文 `<= 10` 词），严禁把整段摘要塞进标题栏；背景归类放到上方小号眉标（eyebrow）。
2. **一页一核心论点**：拒绝堆砌三层嵌套圆角霓虹卡片与满屏项目符号；同页最多 2 个强调色，留白优先。
3. **原图与图标保真律**：保留原始实验图、流程图与图标格式，绝不拉伸变形，也不用廉价简笔画替代精确工程图。
4. **控时动效克制律**：答辩时间紧张时，常规页用快节奏自动入场（总时长 `<= 650 ms`，零额外点击负担），仅在全篇 2–3 个关键转折页（如“痛点→核心问题”“横评→本方案高亮”“双输入→闭环汇总”）设置**点击揭示（Click-1）**。

### Step 2：以固定 16:9 HTML 作为单一真相源起稿
- 复制改造 [html-deck-starter.html](./examples/html-deck-starter.html)：采用 `1920×1080`（或 `1280×720`）固定画布 + `transform: scale(var(--scale))` 居中缩放，避免不同屏幕分辨率导致换行错位。
- 在统一 `META` 数组中同步维护每页标题、时间分配区间、翻页提示与讲稿正文，同时驱动 HTML 备注抽屉、计时器与 PPTX 演讲者备注。
- 涉及分步动效的元素显式标注互不嵌套的 `data-layer="<id>"`（或 `data-step`），便于后续 HTML 点击步进与 4K 分层导出复用同一 DOM。

### Step 3：内置放映控制与印刷级 PDF 备份
- HTML 演示默认配备最小无干扰 HUD：放映/滚动切换（`P`）、方向键/空格翻页、`Shift+→`/`S` 跳过步进、`Home`/`End`、`F` 全屏、`O` 缩略图总览、`N` 讲稿抽屉、`T` 控时倒计时、`Z` 高清图放大镜与 `M` 减弱动效，且不劫持浏览器 `Cmd`/`Ctrl` 系统快捷键。
- 必须内置 `@page { size: 1920px 1080px; margin: 0; }` 与 `@media print`，一键导出无白边 16:9 PDF 投影备份。

### Step 4：如需交付 PPTX，按双轨流水线构建
- **4K 分层动效 PPTX**：在无头浏览器（`deviceScaleFactor: 2`，即 `3840×2160`）中先执行 DOM 溢出检查（`scrollHeight <= clientHeight + 4`），再捕获隐藏动效层后的不透明底图 + 透明背景下的各 `data-layer` 紧致裁切层（保持 `svg defs` 可见且透明化 `#stage`/`#deck`、隐藏 `.hud`），用 Alpha 合成图校验 100% 无错位后，交由 [pptx-ooxml-assembler.py](./examples/pptx-ooxml-assembler.py) 封装为带 Apple 减速曲线（`decel="85000"`）、`rise`/`slide_right`/`slide_left`/`wipe_*`/`fade` 原生 OOXML 动效与完整备注页的 `.pptx`。
- **原生可编辑 PPTX**：按 [pptx-dual-track-pipeline.md](./references/pptx-dual-track-pipeline.md) 的 `python-pptx` 模板，严格锁定 `13.333 × 7.5 in` 网格、显式设置 `a:latin` + `a:ea` 字体、按原始宽高比插图并写入演讲者备注。

### Step 5：自动化只读质检（HTML + PPTX 双格式）
运行内置零依赖只读校验脚本（路径相对于本 Skill 目录 `<skill-dir>`，加 `--strict` 可将标题超长、高密度文本或越界告警升级为非零退出码）：

```bash
python3 -B <skill-dir>/scripts/verify_deck.py <deck.html-or-deck.pptx> --strict --format json
```

脚本默认按 `<= 18` 中文字 / `<= 10` 英文词核查单页标题精简度，对 HTML 校验画布缩放、快捷键/打印样式、本地资产与主动 URI 安全；对 PPTX 校验 ZIP 安全与 OOXML 完整度、16:9 比例、媒体与外链安全、2 mm 容差越界检查、真实备注正文覆盖率与文本密度（`<= 220` 中文字 / `<= 160` 英文词）。

### Step 6：逐页视觉复核与放映说明交付
- 将导出结果（HTML 关键帧 / Composite QA 合成图 / PDF 栅格页）逐页人工或视觉复查，确认零溢出、零重叠、零断图。
- 随成品附简明《放映与控时速查》（快捷键、各页时长锚点、点击揭示位置与无网兜底方案）。

## 验收门控

- [ ] `verify_deck.py --strict` 返回退出码 `0`（或已逐条人工确认放行的告警项）：结构完好、16:9 比例正确、零缺失媒体、零严重越界、标题与文本密度符合红线。
- [ ] HTML 演示已验证可离线单文件打开，键盘翻页（不拦截 `Cmd`/`Ctrl`）、滚动模式、全屏与 `@media print` 均正常。
- [ ] 分层动效 PPTX 已通过合成图还原对比与 ZIP/XML 完整性校验，演讲者备注与时间锚点完整写入 `notesSlide` 正文占位符。
- [ ] 全篇保持克制统一配色与原图保真，无空泛堆砌与 AI 味装饰噪音。
