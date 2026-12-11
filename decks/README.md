# 喵讲堂（MeowTeach）统一本地题库文件夹

把任意学科的题库 `.json` 文件放到本目录（`/Users/liuzf/.gemini/antigravity/scratch/meow-teach/decks/`），网页端会自动扫描加载，**无需修改任何网页代码**！

## 新学科 JSON 题库标准格式

每个文件为一个 JSON 对象（对应一个 `Deck`），支持：
- **KaTeX 数学公式**：所有公式用 `$...$` 或 `$$...$$` 包裹（JSON 中反斜杠需双写，如 `\\frac{1}{2}`）。
- **矢量示意图**：每道题可在 `diagramSvg` 字段附带自包含 `<svg viewBox="0 0 260 140" ...>...</svg>`。
- **专属 AI 现出大题配置**：填写 `subjectGuide`（学科命题说明）和 `chapters`（章节列表）后，首页的「AI 现出一道综合大题」会自动切换成该学科的专属命题器！

```json
{
  "id": "deck-course-slug",
  "title": "课程名称 · 期末综合大题库",
  "description": "题库简介",
  "category": "学科分类（如：材料力学 / 信号与系统 / 高等数学）",
  "icon": "Atom | Cpu | Sigma | BookOpen",
  "color": "rose | amber | indigo | emerald",
  "isBuiltIn": true,
  "createdAt": 1733960000000,
  "subjectGuide": "给 AI 命题教授看的学科背景、教材体系与难度要求说明",
  "chapters": [
    { "id": "random", "label": "全课程随机", "focus": "从所有核心章节随机抽考" },
    { "id": "ch1", "label": "第1章 章节名", "focus": "本章高频考点与题型" }
  ],
  "questions": [
    {
      "id": "course-q-1",
      "title": "【章节·题型】题目标题",
      "prompt": "完整题干（数学公式用 $...$）",
      "difficulty": "easy | medium | hard",
      "tags": ["综合计算", "举一反三", "第1章"],
      "diagramSvg": "<svg viewBox=\"0 0 260 140\" ...>...</svg>",
      "hint": "卡壳时的破题提示",
      "keyPoints": [
        {
          "id": "course-q-1-kp1",
          "label": "第1步标题",
          "explanation": "详细分步推导与核心公式",
          "keywords": ["关键词1", "关键词2"],
          "pitfall": "考场易错点"
        }
      ],
      "modelAnswer": "完整连贯的标准解答与最终结论",
      "analogy": "帮助理解的物理/学科直觉或验算技巧"
    }
  ]
}
```
