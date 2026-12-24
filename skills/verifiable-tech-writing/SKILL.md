---
name: verifiable-tech-writing
description: >-
  Run a spec-driven, verifiable workflow for academic literature reviews,
  engineering competition reports, laboratory report revisions without altering
  experimental data, exam study guides, citation and Markdown table audits, and
  print-ready PDF or CJK matplotlib chart deliverables. Use when writing or
  revising technical documents that need citation closure, canonical numeric
  consistency, immutable lab data preservation, or CJK typography fixes.
---

# Verifiable Technical Writing & Print Pipeline

面向文献综述、工程竞赛报告、课程实验报告与理工科复习指南的**可验证技术写作插件工作流**，杜绝引用断链、前后口径打架、仿真冒充实测、实验数据被误改、表格断裂与中文字体乱码。

## 5 步可验证写作闭环

### 1. 先立单一真相源契约，再动笔
写正文前在目标项目目录建立唯一真相源规范文件（最小模板、四级证据标签与 `rules.json` 示例见 [spec-and-evidence-tiers.md](./references/spec-and-evidence-tiers.md)）：
- **唯一数字口径表**：将能耗、效率、排放因子、样本量、统计占比写死在唯一口径表里，所有章节与图表一律引用同一口径。
- **证据四级标签红线**：严格标注 `【计算】`、`【仿真】`、`【HIL】`、`【实测】`；尚未完成台架实测的数据严禁写成“实测结果”。
- **现行标准核验**：国标/行标必须核对现行有效编号与替代关系，避免沿用已废止旧标准。

### 2. 结构化综合写作（去流水账 + 去 AI 腔）
- 文献综述按**科学问题 / 技术路线 / 争议焦点**综合评述，消除逐条罗列单篇卡片的流水账写法。
- 避免空泛修饰语与对称排比套话；每段围绕「结论 → 量化证据与引用编号 → 工程限制或适用边界」推进。
- 对内部疑点清单逐条建立章节映射，诚实交代传感器精度、小流量误差、污垢衰减等边界条件。

### 3. 实验报告与既有文档的“零多余修改”铁律
当用户要求修改已有实验报告或模板文档时：
- **先列精确变更清单**，仅改动用户明确指定的段落、工况或表格列。
- **原始测量数据不可擅改**：保留原始有效数字与单位，禁止“顺手圆整、美化或补写未要求的分析”。
- 改动后对照原文件核验未授权区域 100% 保持原样。

### 4. 零依赖脚本验收（交付前硬门槛）
在交付 Markdown 报告或转为 Word/PDF 前，运行内置只读验收脚本（路径相对于本 Skill 目录 `<skill-dir>`）：

```bash
python3 <skill-dir>/scripts/verify_markdown_report.py <report.md> \
  --expect-refs <N> \
  --ref-heading "<reference-section-heading>" \
  --must-contain "<canonical-standard-or-metric>" \
  --forbid "<known-regression-phrase>" \
  --format json
```

也可将项目口径写入 JSON 规则文件，通过 `--rules <rules.json>` 一并核验：正文与参考文献表 `1..N` 100% 闭环（`uncited == 0`、`invalid == 0`）、兼容转义竖线与行内代码的 Markdown 表格完好、无畸形引文区间与禁用回归语病。

### 5. 印刷级 PDF 与高清中文科研图表交付
需要导出 PDF 复习指南、竞赛汇报或高分辨率中文图表时，遵循 [print-pdf-and-cjk-charts.md](./references/print-pdf-and-cjk-charts.md)：
- HTML + KaTeX + Inline SVG 排版选用支持 CSS `@page` 边距盒的引擎（WeasyPrint / Prince / Chromium 131+），开启 `print-color-adjust: exact` 并避免卡片与标题断页。
- Matplotlib 中文图显式加载或注册中英文字体并设 `axes.unicode_minus = False`，300–400 DPI 导出后逐页栅格化检查。

## 验收门控

- [ ] 项目真相源规范已锁定核心口径、现行标准与证据标签边界。
- [ ] `verify_markdown_report.py` 返回退出码 `0`（引文闭环、参考文献条目连续、表格完好、无禁用回归语病、必含口径全命中）。
- [ ] 修改既有实验报告时，原始测量数据与未授权章节零改动。
- [ ] 导出 PDF 或高清图表后已完成逐页/逐图视觉检查，确认无公式溢出、无文字重叠、无中文方框或负号乱码。
