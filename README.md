# 🐱 喵讲堂 MeowTeach — 费曼语音讲题学习助手

> **以教促学（Feynman Technique）**：光刷题和看笔记容易产生“看懂了”的错觉。在 **喵讲堂**，**你来当老师开口讲题，猫猫认真听你讲**，实时给出结构化点评与苏格拉底追问，并在每轮结束后把你**讲不出来的内容**自动梳理成白话复盘笔记。

[![CI](https://img.shields.io/badge/CI-TypeScript%20%2B%20Vitest%20%2B%20Build-brightgreen)](#)
[![PWA Ready](https://img.shields.io/badge/PWA-Installable-orange)](#部署与上架)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## ✨ 核心亮点

1. **🎙️ 语音优先的“你讲我听”模式**
   - 内置 Web Speech API 连续语音识别（支持中文 / 英文切换）与实时音频波形反馈，就像给朋友讲题一样自然开口。
   - 识别结果支持随时手动微调（纠正专业术语），也支持打字输入。
   - 可选开启 **TTS 语音朗读**，让猫猫直接把点评和追问读给你听。
2. **🧠 实时反馈 + 苏格拉底式追问**
   - 每次讲完，猫猫从 **准确性 / 完整性 / 清晰度** 三个维度打分，逐条标注核心要点是 `已讲透`、`模糊待补强` 还是 `未讲出`。
   - 针对漏掉的要点提出温和的**苏格拉底追问**，支持多轮补充讲解，直到你自己想通。
3. **📋 一轮结束后的“盲区专项梳理报告”**
   - 每轮练习完成后，自动聚合本轮所有**讲不出来或模糊的知识点**。
   - 逐项对比「你刚才讲到」与「猫猫白话梳理」，附带 **⚠️ 避坑提醒** 和 **💡 生活类比**。
   - 支持 **一键只练本轮薄弱题**、**导出 Markdown 复盘笔记（适配 Obsidian / Notion）**，并自动归档到「复盘本」。
4. **⚡ 零配置即开即用 + 多模型 AI 引擎**
   - **本地智能语义模式**：无需 API Key 即可开箱体验完整的讲题、评分、追问与盲区梳理闭环。
   - **桌面模型模式**通过同源本机代理调用 Gemini、DeepSeek 和 OpenAI 官方接口。网页版可通过已开启题库同步的账号使用在线模型。
5. **📚 自定义题库 & 粘贴笔记一键出题**
   - 内置理论力学、计算机核心原理（计网/OS）、高数与线代直觉精讲题库。
   - 支持粘贴课堂笔记一键生成费曼讲题任务、手动录题以及 JSON 导入。
6. **📱 PWA + App Store / Google Play 就绪**
   - 内置 `manifest.webmanifest` 与离线 Service Worker，可直接安装到手机/电脑桌面。
   - 已配置 `capacitor.config.ts`，附带完整的 [应用商城上架指南](docs/APP_STORE_GUIDE.md)。

---

## 🚀 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 前端开发预览（5174，仅离线）
npm run dev

# 3. 运行单元测试
npm test

# 4. 桌面版构建与运行（macOS，建议 Node.js 24）
npm run build
npm start
```

桌面版使用 `http://localhost:5173`，仅监听 `127.0.0.1`。请勿把服务转发到公网。

### 题库同步（v1.2.0）

在 Mac 上用存有题库的浏览器登录。若曾公开过密码，请先通过设置中的「修改密码与离线备份」修改。首页点击「启用题库同步」，输入当前桌面密码并确认，等「正在同步题库」结束并确认未报错。在其他设备打开网页版，选择「账号登录」，输入同一账号密码。网页端无需注册。同步成功后 Mac 可以关机。

题库和新增的 AI 题目、解题步骤、删除标记会先在本机压缩并加密。云端保存加密快照、账号标识摘要、验证值和版本号。模型密钥、错题、复盘、时长和设置留在设备上。请使用强密码，无密码找回服务。离线时可在已登录的浏览器继续练习，恢复连接后自动同步。请在关闭页面前确认同步完成，同一账号加密压缩后的题库上限为 1.9 MB。删除题库会传播到其他设备。

前台每 45 秒检查变化，重新进入页面或切回应用时也会检查。离线新增题目按 ID 合并，同一题优先保留云端已有的讲解。备份仍可从设置导出，登录页的「从备份文件恢复」用于手动恢复，限没有同名本机记录时使用。

部署使用 Cloudflare Workers 与 D1。独立部署时请替换 cloud/wrangler.jsonc 和 cloud/location.json 中的绑定及地址，执行 cloud/schema.sql，并设置仅在桌面服务和 Worker 中共享的 ENROLL 随机密钥。桌面服务从本机应用数据目录的 enroll.json 读取 ENROLL 字段。请勿提交配置密钥。

### 网页版在线模型（v1.3.0）

点击顶部的模型名称，首次使用需填写对应服务商的密钥并保存。选择 OpenAI 兼容模式时仅支持 OpenAI 官方接口。已保存的密钥按账号在当前浏览器中加密，换浏览器、清除网站数据或修改账号密码后需要重新填写。请只在可信设备上保存。网页版调用时，喵讲堂的云端服务会验证同步账号，并将密钥和当次内容转发给所选服务商，不将这些请求写入题库数据库。使用费用由供应商收取。Mac 的密钥不会同步到其他设备。

### 从 v0.2.0 升级

1. 先在供应商后台轮换旧密钥。退出旧页面并打开桌面版，用原用户名创建桌面账号，设置至少 12 位的新密码。旧版浏览器登录状态和密钥不再使用，首次打开会清理旧设置中的凭据。请保留原浏览器站点数据以便读取题库、错题和复盘。
2. 在设置中分别录入新密钥，点击保存。再次输入会替换，点「移除此设备上的密钥」后保存可删除。真正撤销要在各供应商后台操作。
3. 同一 Mac 用户下的其他浏览器可登录同一桌面账号复用密钥。学习记录仍由各浏览器保存。网页版账号不能授权桌面代理。
4. 服务端使用 scrypt 验证密码，密钥以 AES-256-GCM 加密。数据库与独立密钥文件位于本机用户的 `~/Library/Application Support/MeowTeach/`，均限制为当前系统用户访问。请勿分享或提交该目录。可读取整个目录的本机进程也能取得解密材料。无密码找回服务。旧版若手动配置过 `.env.local`，请在轮换后自行清除旧配置。
5. 选择在线模型时题目、作答或识题图片会发给对应厂商。图片识题前请切换到支持图片的 Gemini 或 OpenAI 模型。模型使用费由供应商收取。

---

## 🏗️ 项目架构

```text
meow-teach/
├── public/
│   ├── manifest.webmanifest      # PWA 应用清单
│   ├── sw.js                     # 离线缓存 Service Worker
│   └── icons/icon.svg            # 应用图标
├── src/
│   ├── types/index.ts            # 核心 TypeScript 数据模型
│   ├── data/defaultDecks.ts      # 内置精选学科题库
│   ├── services/
│   │   ├── speech.ts             # 语音识别、音频波形、TTS 朗读
│   │   ├── evaluator.ts          # 双引擎评估（Gemini / OpenAI 兼容 + 本地语义引擎）
│   │   ├── synthesis.ts          # 本轮盲区专项梳理 & Markdown 导出
│   │   └── storage.ts            # 本地持久化与掌握度统计
│   └── components/
│       ├── CatMascot.tsx         # 多情绪动态 SVG 猫猫学伴
│       ├── VoiceRecorder.tsx     # 语音讲题录音棚组件
│       ├── HomeView.tsx          # 题库首页与学习统计
│       ├── TeachView.tsx         # 费曼讲题交互主界面
│       ├── ReviewView.tsx        # 本轮盲区梳理报告页
│       ├── HistoryView.tsx       # 复盘历史与错题本
│       ├── DeckEditorModal.tsx   # 笔记出题 / 手动录题 / JSON 导入
│       └── SettingsModal.tsx     # AI 引擎、严苛度与语音设置
├── tests/                        # Vitest 单元测试
├── docs/APP_STORE_GUIDE.md       # GitHub Pages / Vercel / iOS / Android 上架指南
├── capacitor.config.ts           # Capacitor 原生打包配置
└── .github/workflows/ci.yml      # GitHub Actions 持续集成
```

---

## 📦 部署与上架

- **Web / PWA 部署**：推送到 GitHub 后，可直接一键部署到 Vercel、Cloudflare Pages 或 GitHub Pages（HTTPS 下自动启用麦克风与 PWA 安装）。
- **iOS App Store / Google Play 上架**：详见 [docs/APP_STORE_GUIDE.md](docs/APP_STORE_GUIDE.md)。

---

## 🧩 实战沉淀 Agent Skills

本项目及关联工程实践已按“单点专注”原则拆分为 **13 个独立 Agent Skill 仓库**发布于 [GitHub 仓库列表](https://github.com/zefangliu7-png?tab=repositories)：

- **多智能体联动、本地优先 AI 与 macOS 伴生**：[`codex-desktop-bridge`](https://github.com/zefangliu7-png/codex-desktop-bridge)、[`e2ee-browser-sync`](https://github.com/zefangliu7-png/e2ee-browser-sync)、[`resilient-llm-gateway`](https://github.com/zefangliu7-png/resilient-llm-gateway)、[`loopback-companion-server`](https://github.com/zefangliu7-png/loopback-companion-server)、[`swift-webview-macos-app`](https://github.com/zefangliu7-png/swift-webview-macos-app)
- **双格式演示文稿（HTML + PPTX）**：[`html-slide-deck`](https://github.com/zefangliu7-png/html-slide-deck)、[`html-to-animated-pptx`](https://github.com/zefangliu7-png/html-to-animated-pptx)、[`editable-pptx-craft`](https://github.com/zefangliu7-png/editable-pptx-craft)
- **确定性工程制图与 SVG 质检**：[`deterministic-svg-engine`](https://github.com/zefangliu7-png/deterministic-svg-engine)、[`svg-diagram-qa`](https://github.com/zefangliu7-png/svg-diagram-qa)
- **可验证学术写作、实验数据保护与高清排版**：[`verifiable-citation-writing`](https://github.com/zefangliu7-png/verifiable-citation-writing)、[`lab-report-safe-edit`](https://github.com/zefangliu7-png/lab-report-safe-edit)、[`cjk-print-pdf-charts`](https://github.com/zefangliu7-png/cjk-print-pdf-charts)

---

## 🤝 参与贡献

欢迎提交 Issue、PR 或分享你的学科题库 JSON！请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源。
