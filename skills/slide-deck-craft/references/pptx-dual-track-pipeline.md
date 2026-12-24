# Dual-Track PPTX Generation Pipeline (4K Layered OOXML + Editable python-pptx)

两条经过实机答辩验证的 `.pptx` 生成路线，均附可直接复制改造的代码骨架。

---

## 路线 A：HTML → 4K 透明分层抓图 → 原生 OOXML 动效 PPTX（高审美答辩首选）

当设计使用了复杂 CSS 排版、精密内联 SVG、数学公式或非系统字体，同时现场又必须使用 PowerPoint / WPS 播放且要求**零缺字、4K 清晰度、丝滑原生动效与演讲者备注**时采用本路线。

### 核心四步流水线

```text
单一真相源 HTML 演示稿（1920×1080，互不嵌套的动效元素标 data-layer="id"）
  ├─ 1. DOM 溢出检查（headless Chromium, device_scale_factor=2 -> 3840×2160）
  ├─ 2. 分层抓图：
  │     ├─ Base 底图：隐藏所有 [data-layer] 与 .hud 后截不透明 4K PNG
  │     └─ 透明动效层：透空 #stage/#deck/.slide，仅显单个 [data-layer]（保留 svg defs！）
  │        → Pillow 取 Alpha 通道紧致外接框 bbox + 8px 限幅裁切
  ├─ 3. Alpha 合成验收：把全部透明裁切层按精确坐标贴回 Base，导出 QA 预览图人工核验 100% 还原
  └─ 4. 零依赖 OOXML 组装（见 examples/pptx-ooxml-assembler.py）：
        → 12192000 × 6858000 EMU（13.333 × 7.5 in）
        → 精确像素转 EMU + Apple 减速动画 + 快速淡入切页 + 演讲者备注 notesSlide
```

### 透明抓图最关键的 5 个防坑细节

1. **必须同步透空 `#stage` / `#deck` 并隐藏 HUD**：否则深色 `#stage` 背景会撑满整屏、悬浮 `.hud` 会被永久烤进每张分层图。
2. **必须保持 `svg defs` 可见且隔离嵌套 `data-layer`**：隐藏其他节点时，若把 `<svg><defs>` 中的箭头 `<marker>` 或渐变藏掉，SVG 箭头会消失；同时尽量避免嵌套 `data-layer`，并在隔离样式中屏蔽子级 `[data-layer]`：
   ```css
   html, body, #stage, #deck, .slide { background: transparent !important; }
   .hud, .notes-drawer, .timer-pill, .modal { display: none !important; }
   #slide-N * { visibility: hidden !important; }
   #slide-N svg, #slide-N svg defs, #slide-N svg defs * { visibility: visible !important; }
   #slide-N svg * { visibility: hidden !important; }
   #slide-N svg defs, #slide-N svg defs * { visibility: visible !important; }
   #slide-N [data-layer="target"], #slide-N [data-layer="target"] * { visibility: visible !important; }
   #slide-N [data-layer="target"] [data-layer], #slide-N [data-layer="target"] [data-layer] * { visibility: hidden !important; }
   ```
3. **等待字体与图像完全就绪**：抓图前 `await document.fonts.ready` 并核查所有 `<img>` 的 `naturalWidth > 0`，遇断图立即中止。
4. **空层与全屏不透明层拦截**：对每张透明层校验 `bbox is not None` 且 `bbox != (0, 0, 3840, 2160)`；命中全屏说明外层背景未透空。
5. **文件名规范化**：macOS 文件名常含 NFD 组合字符，输出 `.pptx` 文件名执行 `unicodedata.normalize("NFC", name)` 避免跨平台乱码同时保留数学符号原貌。

### 可复制抓图与 QA 合成骨架（Playwright + Pillow）

```python
import io, json
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

W_CSS, H_CSS, SCALE = 1920, 1080, 2
W_PX, H_PX = W_CSS * SCALE, H_CSS * SCALE

def capture_deck_layers(html_url: str, slide_specs: list[dict], out_dir: Path, qa_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    qa_dir.mkdir(parents=True, exist_ok=True)
    manifest = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": W_CSS, "height": H_CSS}, device_scale_factor=SCALE)
        page.goto(html_url, wait_until="networkidle")
        page.evaluate("() => document.fonts.ready")
        broken = page.evaluate("() => Array.from(document.images).filter(i => !i.naturalWidth).map(i => i.src)")
        if broken:
            raise RuntimeError(f"Broken images: {broken}")

        for spec in slide_specs:
            n = spec["slide"]
            sid = f"#slide-{n}"
            page.evaluate(f"window.showSlide({n - 1})")
            page.evaluate("() => { document.getElementById('__cap')?.remove(); }")

            # 1) DOM overflow check
            ov = page.evaluate(f"() => {{ const s = document.querySelector('{sid}'); return s.scrollHeight > 1081 || s.scrollWidth > 1921; }}")
            if ov:
                raise RuntimeError(f"Slide {n} overflows 1920x1080 canvas")

            # 2) Capture opaque base (hiding animated layers and floating HUD)
            hide_sels = ", ".join(f'{sid} [data-layer="{l["id"]}"], {sid} [data-layer="{l["id"]}"] *' for l in spec["layers"])
            base_css = f".hud, .notes-drawer, .timer-pill, .modal {{ display: none !important; }} {hide_sels} {{ visibility: hidden !important; }}"
            page.add_style_tag(content=base_css)
            base_bytes = page.screenshot(type="png", omit_background=False)
            base_name = f"s{n:02d}_base.png"
            (out_dir / base_name).write_bytes(base_bytes)
            comp = Image.open(io.BytesIO(base_bytes)).convert("RGBA")

            # 3) Capture each isolated transparent layer + tight bbox crop
            layers_meta = []
            for lyr in spec["layers"]:
                lid = lyr["id"]
                iso_css = "\n".join([
                    "html, body, #stage, #deck, .slide { background: transparent !important; }",
                    ".hud, .notes-drawer, .timer-pill, .modal { display: none !important; }",
                    f"{sid} * {{ visibility: hidden !important; }}",
                    f"{sid} svg, {sid} svg defs, {sid} svg defs * {{ visibility: visible !important; }}",
                    f"{sid} svg * {{ visibility: hidden !important; }}",
                    f"{sid} svg defs, {sid} svg defs * {{ visibility: visible !important; }}",
                    f'{sid} [data-layer="{lid}"], {sid} [data-layer="{lid}"] * {{ visibility: visible !important; }}',
                    f'{sid} [data-layer="{lid}"] [data-layer], {sid} [data-layer="{lid}"] [data-layer] * {{ visibility: hidden !important; }}',
                ])
                page.evaluate("(css) => { let s = document.getElementById('__cap'); if (!s) { s = document.createElement('style'); s.id = '__cap'; document.head.appendChild(s); } s.textContent = css; }", iso_css)
                raw = page.screenshot(type="png", omit_background=True)
                im = Image.open(io.BytesIO(raw)).convert("RGBA")
                bbox = im.getchannel("A").getbbox()
                if bbox is None or bbox == (0, 0, W_PX, H_PX):
                    raise RuntimeError(f"Invalid alpha bbox on slide {n} layer {lid}: {bbox}")
                x0, y0 = max(0, bbox[0] - 8), max(0, bbox[1] - 8)
                x1, y1 = min(W_PX, bbox[2] + 8), min(H_PX, bbox[3] + 8)
                crop = im.crop((x0, y0, x1, y1))
                fname = f"s{n:02d}_{lid}.png"
                crop.save(out_dir / fname, format="PNG", optimize=True)
                comp.alpha_composite(crop, (x0, y0))
                layers_meta.append({"id": lid, "file": fname, "box": [x0, y0, x1, y1], "anim": lyr["anim"]})

            qa = comp.convert("RGB")
            qa.thumbnail((1280, 720), Image.LANCZOS)
            qa.save(qa_dir / f"slide_{n:02d}.jpg", quality=88)
            manifest.append({"slide": n, "title": spec["title"], "notes": spec["notes"], "base": base_name, "layers": layers_meta})

        browser.close()
    (out_dir / "layers_manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
```

### 原生 OOXML Apple 减速动效参数表

完整零依赖组装脚本见 [pptx-ooxml-assembler.py](../examples/pptx-ooxml-assembler.py)，内置 7 种克制动效：

| `kind` | 视觉效果 | OOXML 关键参数 | 推荐用途 |
| :--- | :--- | :--- | :--- |
| `rise` | 微上浮 + 淡入 | `presetID="42"`, `#ppt_y+0.018 -> #ppt_y`, `decel="85000"`, `dur=340–480ms` | 标题、核心卡片、数据块 |
| `slide_right` | 自左向右轻滑入 + 淡入 | `presetID="42"`, `#ppt_x-0.020 -> #ppt_x`, `decel="85000"`, `dur=380–440ms` | 左侧引导栏、递进结论 |
| `slide_left` | 自右向左轻滑入 + 淡入 | `presetID="42"`, `#ppt_x+0.020 -> #ppt_x`, `decel="85000"`, `dur=380–440ms` | 右侧解读栏、补充说明 |
| `wipe_right` | 自左向右擦除 | `presetID="22"`, `presetSubtype="8"`, `filter="wipe(right)"`, `dur=420–520ms` | 页眉彩条、横向流程、甘特条 |
| `wipe_down` | 自上而下擦除 | `presetID="22"`, `presetSubtype="1"`, `filter="wipe(down)"`, `dur=300–500ms` | 向下推导箭头、技术路线主干 |
| `wipe_left` / `wipe_up` | 反向擦除 | `presetID="22"`, `presetSubtype="2"` / `"4"` | 回流/逆流路径 |
| `fade` | 纯粹淡入 | `presetID="10"`, `filter="fade"`, `dur=320–420ms` | 注释、闭环反馈线、表底标注 |

动效分组约定：
- `group: "entry"`：切入本页后自动错峰播放（`delay` 间隔 `80–110ms`，首个 `withEffect`），答辩无需多按翻页笔。
- `group: "click1"` / `"click2"` / `"clickN"`：首元素设 `clickEffect`、同组后续元素设 `withEffect`，按一次翻页笔整组协调揭示。

---

## 路线 B：原生可编辑文本 PPTX（`python-pptx`）

当合作者必须直接在 PowerPoint 中编辑文字或表格时采用本路线，遵守跨平台防变形约束（`13.333 × 7.5 in`、同时声明 `a:latin` 与 `a:ea` 字体、每页 `<= 220` 中文字 / `<= 160` 英文词、2 mm 越界容差、300–400 DPI 按比例插图、完整演讲者备注）：

```python
from pathlib import Path
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

def set_bilingual_font(run, latin: str = "Helvetica Neue", ea: str = "Microsoft YaHei", size_pt: int = 20, bold: bool = False, rgb=(29, 29, 31)) -> None:
    run.font.name = latin
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.color.rgb = RGBColor(*rgb)
    rPr = run._r.get_or_add_rPr()
    for old in rPr.findall(qn("a:ea")):
        rPr.remove(old)
    ea_el = OxmlElement("a:ea")
    ea_el.set("typeface", ea)
    rPr.append(ea_el)

def add_picture_fit(slide, img_path: Path, left_in: float, top_in: float, max_w_in: float, max_h_in: float) -> None:
    with Image.open(img_path) as im:
        w, h = im.size
    scale = min(max_w_in / w, max_h_in / h)
    slide.shapes.add_picture(str(img_path), Inches(left_in), Inches(top_in), width=Inches(w * scale), height=Inches(h * scale))

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
slide = prs.slides.add_slide(prs.slide_layouts[6])  # Blank layout

tb = slide.shapes.add_textbox(Inches(0.65), Inches(0.55), Inches(12.0), Inches(0.85))
p = tb.text_frame.paragraphs[0]
set_bilingual_font(p.add_run(), size_pt=30, bold=True)
p.runs[0].text = "三段闭环打通感知、规划与验证"

slide.notes_slide.notes_text_frame.text = "【P02｜0:25–1:15｜约 50 s】此处写本页口播讲稿与关键数字口径。"
prs.save("editable_deck.pptx")
```

打包完成后运行 `python3 -B <skill-dir>/scripts/verify_deck.py editable_deck.pptx --strict` 校验 16:9 尺寸、媒体关系完整性、2 mm 形状越界、备注覆盖率与文本密度，并导出 PDF 逐页视觉抽查。
