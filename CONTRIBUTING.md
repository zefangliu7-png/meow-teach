# Contributing to MeowTeach (喵讲堂)

感谢你对 **喵讲堂 MeowTeach** 的关注！欢迎任何形式的贡献，包括新学科题库、语音交互优化、UI 改进或 Bug 修复。

## 开发流程

1. Fork 本仓库并创建你的特性分支：`git checkout -b feat/your-feature`
2. 安装依赖：`npm install`
3. 启动本地开发：`npm run dev`
4. 提交前请确保所有检查通过：
   ```bash
   npm run lint
   npm test
   npm run build
   ```
5. 提交清晰的 Commit Message 并发起 Pull Request。

## 贡献新题库

你可以在 `src/data/defaultDecks.ts` 中参考现有结构添加新题库，每道题建议包含：
- `title`：简洁明了的核心问题
- `prompt`：引导学习者开口讲题的对话情境
- `keyPoints`：3 个左右的原子核心要点（附白话解释、关键词和常见误区）
- `analogy`：一个贴近生活的费曼类比
