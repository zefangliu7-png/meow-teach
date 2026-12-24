# Print-Grade HTML-to-PDF & High-DPI CJK Chart Recipe

沉淀自理工科复习指南与课程社会实践报告高清出图流水线的排版规范。

## 1. HTML + KaTeX + Inline SVG → A4 PDF 排版规范

- **引擎兼容性选择**：
  - CSS Paged Media 边距盒（`@top-left`、`@bottom-center`、`counter(pages)`）在 **WeasyPrint**、**Prince** 以及 **Chromium 131+**（需配合 `--print-to-pdf-no-header` 抑制浏览器自带页眉）下稳定生效；旧版无头 Chrome 会忽略边距盒，需要该功能时优先选用 WeasyPrint 或新版 Chromium。
- **精确 `@page` 盒模型**：
  ```css
  @page {
    size: A4;
    margin: 16mm 15mm 17mm 15mm;
    @top-left { content: "文档标题"; font-size: 8.5pt; color: #64748b; }
    @bottom-center { content: "— " counter(page) " / " counter(pages) " —"; font-size: 8.5pt; color: #64748b; }
  }
  @page :first {
    @top-left { content: none; }
    @top-right { content: none; }
    @bottom-center { content: none; }
  }
  ```
- **保真配色与防断页**：
  - `body` 开启 `-webkit-print-color-adjust: exact; print-color-adjust: exact;` 保留卡片背景、徽章与重点提示色。
  - 例题卡片、图表容器与公式块设置 `break-inside: avoid;`；标题设置 `break-after: avoid;`，杜绝标题孤悬页尾。
- **逐页视觉验收**：
  生成 PDF 后按页栅格化检查无公式右溢、无宽表格截断、无 SVG 图例重叠：
  ```bash
  # 使用 Poppler 逐页转 PNG 预览
  pdftoppm -png -r 150 output.pdf preview_page
  # 或在 macOS 无 Poppler 时生成快速缩略图
  qlmanage -t -s 1600 -o preview_dir output.pdf
  ```

## 2. Matplotlib 高清中英文混排图表规范

- **无头渲染**：脚本开头设置 `matplotlib.use("Agg")`，确保命令行批量出图稳定。
- **跨平台中文字体注册 + 负号修正**：
  - 设置 `plt.rcParams["axes.unicode_minus"] = False`，避免坐标轴负号变成方框。
  - **推荐全局注册**：用 `matplotlib.font_manager.fontManager.addfont(font_path)` 注册已探测到的本机字体文件后写入 `plt.rcParams["font.sans-serif"]`（macOS 常见 `Songti SC` / `PingFang SC` / `STHeiti`，Windows 常见 `SimSun` / `Microsoft YaHei`，Linux 常见 `Noto Sans CJK SC`），这样坐标刻度、图例与标题自动生效，无需在每个文本调用重复传 `FontProperties`。
  - 仅在需要混排特定字体（如中文正文配 `Times New Roman` 数字标签）时，再针对局部元素传独立 `FontProperties`。
- **印刷分辨率与克制审美**：
  - 图表输出 `dpi=300` 至 `dpi=400`，纯白底色、低饱和主辅色（最多 3 色）、去除冗余上方与右侧边框线（top/right spines），数据标签保留统一有效数字并远离坐标轴线。
- **PPT / HTML 汇报去 AI 味原则**：
  - 标题用**精简结论句**概述该页核心，不堆砌冗长副标题；
  - 一页只讲一个核心论点，保留清晰留白，原始图标与专业示意图不随意拉伸变形。
