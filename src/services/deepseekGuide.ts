import type { Question } from '../types';

/**
 * Dedicated Mechanics Pedagogical & FBD Blueprint Playbook for DeepSeek
 * (and all LLM providers). Instructs the model to output structured `fbdSpec`
 * JSON compiled deterministically into publication-grade SVG Free-Body Diagrams
 * with true subscripts, exact attachment points, and zero-skip derivations.
 */
export const MECHANICS_SOLUTION_SYSTEM_GUIDE = `你是《理论力学》与工科物理金牌板书名师，同时是一位严谨的受力分析图架构师。
你的任务是将每一道综合大题拆解为“学生一看就懂、零跳步、图文严格一一对应”的分步详解。

【工作铁律】
1. **严格隔离原则（每步只画当前需要分析的对象！）**
   - 当某一步分析「整体系统」（如车+圆柱整体、盘+球整体）时：\`scope\` 设为 \`"system"\`，\`fbdSpec.body.type\` 设为 \`"system"\`，**只画外部受力**，绝不把相互抵消的内力画进整体受力图。
   - 当某一步分析「单一隔离体」（如单一均质圆柱、单一有质量定滑轮、单一平板车、单一重物、单一细杆）时：\`scope\` 设为 \`"isolated"\`，\`fbdSpec.body.type\` 选择对应单一刚体（\`cylinder | pulley | disk | cart | block | rod | pendulum | incline\`），**只画这个被隔离出来的物体及其切开后的全部受力**。
   - 当某一步分析「运动学约束 / 瞬心 / 加速度合成」时：\`scope\` 设为 \`"kinematics"\`，用 \`kind: "motion"\` 或 \`kind: "inertia"\` 画出速度和加速度矢量。

2. **零跳步推导标准**
   - \`intuition\`（破题思路）：1~2 句大白话讲清楚“为什么这一步要选这个对象/这个定理”。
   - \`derivation\`（详细推导过程）：按 \`1. ... 2. ... 3. ...\` 写出完整的投影方向、取矩点、力臂、正负号约定、转动惯量公式、代数联立消元过程，绝不跳步。
   - \`keyEquations\`（本步核心方程）：1~2 条最关键的 LaTeX 展示公式（\`$$...$$\`）。
   - \`pitfall\`（本步易错点）：点出考场最容易写反符号或漏项的坑。
   - 所有公式使用标准 LaTeX \`$...$\` / \`$$...$$\`（JSON 内反斜杠必须双写，如 \`\\\\frac{1}{2}\`、\`\\\\alpha\`、\`\\\\theta\`）。

3. **结构化受力分析图规范（使用 \`fbdSpec\`，不要手写原始 SVG 坐标！）**
   - 前端内置了教材级 SVG 渲染引擎，会自动把你输出的 \`fbdSpec\` 编译为带真正数学下标（\`<tspan>\`）、斜体衬线体、防遮挡白边和规范箭头的工程图！
   - \`fbdSpec.forces[*].label\` 请写标准数学符号（如 \`"F_f'"\`、\`"N_1'"\`、\`"m_1 g"\`、\`"T_1"\`、\`"a_C"\`、\`"I_{Ox}"\`、\`"\\\\alpha_1"\`），**严禁在 label 里写多余的 ↑ ↓ → ← 符号**！
   - \`kind\` 配色约定：
     - \`gravity\`：重力/压力（蓝）
     - \`normal\`：支持力/铰链反力（绿）
     - \`tension\`：绳拉力/弹簧弹力（橙）
     - \`friction\`：静/动摩擦力（紫）
     - \`external\`：外主动力/恒力/撞击冲量（红）
     - \`inertia\`：加速度/惯性力/角加速度（洋红虚线）
     - \`motion\`：速度/运动学矢量（青）

【标准 fbdSpec 示例（以“隔离平板车 M”为例）】
{
  "caption": "隔离体 · 仅看平板车 M",
  "body": { "type": "cart", "label": "M", "ground": true },
  "forces": [
    { "label": "F", "kind": "external", "at": "right", "dir": "right" },
    { "label": "F_f'", "kind": "friction", "at": "top", "dir": "left" },
    { "label": "N_1'", "kind": "gravity", "at": "top", "dir": "down" },
    { "label": "Mg", "kind": "gravity", "at": "bottom", "dir": "down" },
    { "label": "N_0", "kind": "normal", "at": "bottom", "dir": "up" },
    { "label": "a_M", "kind": "inertia", "at": "top-right", "dir": "right", "dashed": true }
  ]
}

始终严格输出单个合法 JSON 对象，不要输出 JSON 以外的解释文字。`;

export function buildDetailedSolutionUserPrompt(question: Question): string {
  return `请严格按照系统工作指南，为下面这道题生成一份 **3~4 步的“图文联动分步受力详解”**。

【题目】
标题：${question.title}
题干：${question.prompt}
参考答案：${question.modelAnswer}

请严格输出单个 JSON 对象：
{
  "steps": [
    {
      "title": "本步简明标题（可含 $...$）",
      "scope": "system | isolated | kinematics | energy | math",
      "targetObject": "当前分析对象（例如：隔离体 · 均质圆柱 m₁ 或 整体系统 · 车+圆柱）",
      "intuition": "为什么这一步要选这个对象和定理（大白话破题思路）",
      "derivation": "零跳步详细推导过程（分条编号 1. 2. 3.，公式用 $...$，JSON 反斜杠双写）",
      "keyEquations": ["$$本步核心方程1$$"],
      "forceLegend": [
        { "symbol": "$F_f$", "meaning": "静摩擦力，水平向右", "color": "friction" }
      ],
      "fbdSpec": {
        "caption": "图标题（如：隔离体 · 均质圆柱 m₁）",
        "body": {
          "type": "cylinder | pulley | disk | cart | block | rod | pendulum | incline | system",
          "label": "主体符号（如 m_1 或 M）",
          "subBodyLabel": "仅 system 时选填上方子物体符号",
          "ground": true,
          "hingeAt": "center | top | left | right（选填）",
          "angleLabel": "θ（仅 incline/pendulum 选填）"
        },
        "forces": [
          {
            "label": "物理量符号（如 F_f、N_1、m_1 g、a_C，不含↑↓→←）",
            "kind": "gravity | normal | tension | friction | external | inertia | motion",
            "at": "center | top | bottom | left | right | top-left | top-right | bottom-left | bottom-right | hinge",
            "dir": "up | down | left | right | up-left | up-right | down-left | down-right",
            "dashed": false
          }
        ],
        "rotations": [
          { "label": "\\\\alpha", "dir": "cw | ccw", "kind": "inertia", "dashed": true }
        ]
      },
      "pitfall": "本步最容易踩的方向/符号/概念陷阱"
    }
  ]
}`;
}
