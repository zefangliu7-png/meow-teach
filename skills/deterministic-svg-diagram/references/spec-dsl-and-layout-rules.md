# Spec DSL & Deterministic SVG Layout Rules

提炼自工程电路图（11 种拓扑）与理论力学机构图（15 种场景）的确定性编译实践。

## 1. 判别联合 Spec 设计要点与最小样例

1. **顶层单一判别键**：使用 `topology`（电路）或 `scene`（机构）作为必填枚举字段，编译前先做白名单校验。
2. **语义字段而非像素坐标**：模型只填物理语义与符号，坐标完全由编译器计算。
3. **无剧透原则（Exam-Grade Mode）**：考题示意图只画题目已知量、约束和运动标注，不提前画出待求未知内力或答案箭头；分步解析图才允许叠加隔离体受力与相量分解。

### 最小合法 Spec 示例

```json
// 并联电路拓扑
{
  "topology": "parallel_branches",
  "title": "RL 并联电容 C 功率因数补偿",
  "branches": [
    { "elements": [{ "kind": "voltage_source", "label": "U", "value": "220 V", "polarity": "+" }] },
    { "elements": [{ "kind": "resistor", "label": "R_1", "value": "30 Ω" }, { "kind": "inductor", "label": "L", "value": "127.3 mH" }] },
    { "elements": [{ "kind": "capacitor", "label": "C" }] }
  ]
}
```

```json
// 复平面相量图
{
  "topology": "phasor_diagram",
  "semicircle": true,
  "phasors": [
    { "label": "\\dot U", "angleDeg": 0, "magnitude": 1.0, "color": "blue" },
    { "label": "\\dot I_1", "angleDeg": -53, "magnitude": 0.72, "color": "red" }
  ]
}
```

```json
// 力学固定斜面机构
{
  "scene": "fixed_incline_roller",
  "primaryLabel": "m",
  "bodyShape": "cylinder",
  "angleLabel": "\\alpha",
  "angleDeg": 30,
  "motionLabel": "a"
}
```

## 2. 防重叠分区布局规范

- **画布比例**：标准卡片示意图推荐 `viewBox="0 0 360 216"`（电路）或 `viewBox="0 0 320 190"`（机构），为顶部图题与四周标注预留 >= 24px 净空。
- **分区隔离**：
  - 顶部带（`y < 24`）：仅放精简图题，不放支路电流或元件值。
  - 主结构带：导线、元件、滑块、斜面、支座。
  - 外侧标注带：支路电流箭头、端口电压、角度弧线；KVL 绕行文字改画回路内部虚线圆弧，避免与顶部电阻标签碰撞。
- **标签去重与精简**：
  - 自动折叠重复拼接（如 `C = C` → `C`，`U_R = 6V = 3Ω` 截断重复赋值）。
  - 短数值（如 `3 Ω`、`10 V`）可直接内嵌矩形电阻框，释放导线外侧空间。

## 3. 数学符号 `<tspan>` 规范化

SVG 原生不渲染 LaTeX，需在文本编译器中将常见数学记号转换为标准 `<tspan>`：
- 下标：`U_ab`、`R_1`、`a_r`、`I_{1}` → `<tspan dy="3" font-size="0.72em">...</tspan><tspan dy="-3">`
- 相量点：同时兼容 `\dot{I}_1` 与无花括号的 `\dot I_1`（用组合上点 `U+0307` 或独立点符渲染）
- 角度与希腊字母：`90^\circ` → `90°`，`\alpha` / `\theta` / `\omega` / `\Omega` → 对应 Unicode 符号
- 可读性描边光环：
  ```xml
  <text paint-order="stroke" stroke="#FFFFFF" stroke-width="3.6" stroke-linejoin="round">...</text>
  ```

## 4. 两遍自适应视口布局（Two-Pass Auto-Scaling）

适用于相量图、多向量合成图、不规则受力图：
1. **Pass 1**：在归一化数学坐标系下（注意 SVG 垂直轴向下为 `+y`，角度转换必须用 `dx = r * cos(θ)`、`dy = -r * sin(θ)`），根据 `magnitude`、`angleDeg`、`fromIndex`（首尾相加链）和半圆/角度弧计算所有几何端点与文字锚点的外接矩形 `(minX, minY, maxX, maxY)`。
2. **Pass 2**：对共线或单点情形强制设置跨度下限 `spanW = max(maxX - minX, 0.25)`、`spanH = max(maxY - minY, 0.25)` 防止除零；再结合画布安全边距 `pad` 计算统一缩放系数 `scale = min(availW / spanW, availH / spanH)` 与居中平移量，输出最终 SVG 元素，确保任意角度与幅值永不裁切出界。
