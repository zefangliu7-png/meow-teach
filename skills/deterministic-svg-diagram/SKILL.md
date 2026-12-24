---
name: deterministic-svg-diagram
description: >-
  Build or repair deterministic, spec-driven SVG diagram generators for
  engineering circuits, phasor diagrams, free-body diagrams, physics mechanisms,
  and academic figures, or validate and sanitize existing SVGs. Use when the
  user wants to generate accurate technical SVGs without raw LLM coordinate
  hallucinations, fix overlapping SVG labels or clipped arrows, stop cross-topic
  diagram mismatches, or audit inline SVGs. Not for brand logos, UI icons, or
  artistic illustrations.
---

# Deterministic SVG Diagram Engine

用「学科硬路由 → 受控 Spec DSL → 确定性 SVG 编译器 → 双向校验与单轮纠偏」替代让大模型直接手写 SVG 坐标，彻底解决理工科与技术文档配图的几何失真、标注重叠与图文脱节。

## 架构主线

```text
题目/文档意图
  └─▶ 学科硬路由（Subject Profile Isolation）
        └─▶ 受控 Spec DSL（discriminated union: topology / scene）
              └─▶ 语义一致性校验（防错配 + 防误杀）
                    ├─ 合法 ──▶ 确定性分区 SVG 编译器 ──▶ SVG 卫生与碰撞检查
                    ├─ 可纠偏 ─▶ 1 轮 Checker→Builder 定向重试
                    ├─ 标准题 ─▶ 无歧义确定性回退构图（提取真实数值）
                    └─ 不可确认 ─▶ 隐藏错误图 + 自动清理孤立“如图所示”字样
```

## 5 步执行流程

### Step 1：收敛有穷 Spec DSL（绝不裸写 SVG）
- 将高频图谱定义为带单一判别键的联合类型（如电路 `topology` 枚举、力学 `scene` 枚举），模型只填物理语义字段（元件、极性、角度、幅值、连接方式），不输出像素坐标。
- 最小 Spec JSON 样例、`<tspan>` 数学符号与两遍自适应缩放规则见 [spec-dsl-and-layout-rules.md](./references/spec-dsl-and-layout-rules.md)。

### Step 2：实现分区画布与防重叠编译器
- 为标题区、元件数值区、箭头/端口标注区划分互不重叠的坐标带；所有数学文本叠加 `paint-order="stroke"` 白色描边光环。
- 相量图与多向量合成图采用**两遍布局（Two-Pass Auto-Scaling）**：先求端点与圆弧外接框（对零跨度共线情形设最小下限防除零，注意 SVG 向下为 `+y` 需用 `-sin(θ)`），再统一等比缩放居中。

### Step 3：配置学科硬路由与无剧透出题约束
- 按学科配置强制路由：电工题库从代码底层物理隔离力学引擎，杜绝跨学科误画。
- 考题示意图默认“无剧透”：只画已知量与约束，不提前画出待求未知内力。
- 出题 Prompt 中**不写 `"diagram": null` 占位**（防模型偷懒放弃画图），**不贴单一固定 RLC 完整样例**（防模型照抄模板）。

### Step 4：接入双向校验、单轮重试与安全回退
完整规则见 [anti-mismatch-and-retry.md](./references/anti-mismatch-and-retry.md)：
- 拦截真错配（固定斜面画成可动楔块、空导线框、必填元件为空），放行合理等效描述（如铁心线圈等效 R-L 串联并联 C 补偿电路不强判磁路）。
- 校验失败时把具体原因回传模型执行 **1 轮**定向纠偏；对无歧义高频标准题提供正则提参确定性回退；仍不可确认时隐藏图形并清理题干中孤立的“如图所示 / 如下图所示 / 如图”。

### Step 5：运行只读 SVG 卫生与碰撞验证
```bash
python3 <skill-dir>/scripts/check_svg_hygiene.py <path-to-svg-or-html> --format json
```
脚本使用 `html.parser` 提取内联 SVG（跳过注释与 `<script>`），校验 `viewBox`、主动内容安全（阻断 `<script>`、`<foreignObject>`、事件属性、危险 URI 与动画劫持）、重复 ID、未渲染 LaTeX 泄漏、真实可见图元数及考虑 `translate` 偏移后的文本碰撞（严重重叠 `< 4px` 直接失败，近距 `< 10px` 告警，加 `--fail-on-overlap` 可将告警升为错误）。

## 验收门控

- [ ] 每个支持图谱均覆盖单元测试（含跨学科反泄漏、共线极值缩放与空框拦截）。
- [ ] `check_svg_hygiene.py` 返回退出码 `0`：有效 XML 与数值 `viewBox`、零主动安全向量、零重复 ID、零未渲染 LaTeX 泄漏、零严重文本碰撞（`< 4px`）。
- [ ] 无图回退路径已验证能自动清理孤立的“如图所示”引用。
