# Standalone Interactive HTML Deck Architecture

单文件、零依赖、离线双击即映的 16:9 HTML 演示文稿技术蓝图（可复制起步模板见 [html-deck-starter.html](../examples/html-deck-starter.html)）。

## 1. 固定画布等比缩放（告别多屏错位）

不要用流式 `%`/`vh` 排版做 PPT（换投影仪分辨率必然文字挤出或断行）。统一锁定设计稿画布（推荐 `1920 × 1080` 或 `1280 × 720`），外层视口仅做整体等比缩放：

```css
#stage {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #000000;
}
#deck {
  position: relative;
  flex: 0 0 1920px;
  width: 1920px;
  height: 1080px;
  transform: scale(var(--scale, 1));
  transform-origin: center center;
  overflow: hidden;
}
```

```js
function updateScale() {
  const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  document.documentElement.style.setProperty('--scale', s.toFixed(4));
}
window.addEventListener('resize', updateScale);
```

## 2. 双模式与完整快捷键体系

| 快捷键 | 行为 | 适用场景 |
| :--- | :--- | :--- |
| `→` / `Space` / `PageDown` | 下一步步进揭示或翻下一页 | 现场放映主操作 |
| `←` / `PageUp` | 回退一步或返回上一页 | 回答提问回翻 |
| `Shift + →` / `S` | 跳过本页剩余步进直达完整态 | 时间紧张快进 |
| `P` | 切换 **Present（全屏单页）** / **Scroll（长页审阅）** | 改稿浏览与现场放映切换 |
| `F` | 进入/退出浏览器全屏 | 投影仪全屏展示 |
| `O` / `G` | 打开/关闭全篇缩略图总览网格 | 评委点名跳页 |
| `N` | 开关演讲者备注抽屉（同步读取 `META`） | 排练或双屏提词 |
| `T` | 开关答辩计时器（超时自动变警示色） | 严格控时（3/5/10 分钟） |
| `Z` | 弹出高清图片放大镜（支持滚轮缩放） | 展示细节图/曲线/架构图 |
| `M` | 切换减弱动效（`prefers-reduced-motion`） | 低配投影电脑兜底 |
| `1–9` / `Home` / `End` | 快速直达指定页、首页或末页 | Q&A 精准定位 |

## 3. 单文件离线打包与打印级 PDF 备份

- **零外部依赖**：所有 CSS、JS 与内联 SVG 直接写在单份 `.html` 内；少量关键位图用 base64 Data URI 嵌入（控制单图尺寸避免文件过肿），确保拷贝到断网教室 Windows 电脑也能用 Edge/Chrome 直接双击秒开。
- **无白边 16:9 打印样式**：
  ```css
  @page { size: 1920px 1080px; margin: 0; }
  @media print {
    html, body { background: #fff !important; overflow: visible !important; height: auto !important; }
    #stage { position: static !important; display: block !important; background: none !important; }
    #deck { transform: none !important; width: 1920px !important; height: auto !important; overflow: visible !important; }
    .slide { position: relative !important; display: flex !important; break-after: page; page-break-after: always; }
    .hud, .modal, .notes-drawer, .timer-pill { display: none !important; }
  }
  ```
- **导出前必做 DOM 溢出自检**：在无头浏览器中遍历每页验证 `slide.scrollHeight <= 1081` 且核心卡片 `el.scrollHeight <= el.clientHeight + 4`，提前消灭文字截断。
