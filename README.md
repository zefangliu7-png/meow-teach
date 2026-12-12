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
   - **桌面模型模式**通过同源本机代理调用 Gemini、DeepSeek 和 OpenAI 官方接口。GitHub Pages 仅提供离线模式。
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

### 换设备使用（v1.1.0）

在原浏览器登录后打开设置，桌面版选择「换设备与修改密码」，网页版选择「导出换机文件」。用当前登录密码导出加密的 `.meow` 文件，通过隔空投送等方式传到新设备。在新设备的网页登录页选择「从其他设备导入」，选定文件并输入导出时的账号和密码。只导入本人创建的文件。

这是一次性迁移。后续学习进度和密码各自独立，网页版无法使用桌面 API 密钥。请勿清除目标浏览器的站点数据。已有同名账号或记录时导入会停止。若原密码曾公开，请先在桌面版更换密码再导出。改密不会更新旧文件或已经导入的副本。

### 从 v0.2.0 升级

1. 先在供应商后台轮换旧密钥。退出旧页面并打开桌面版，用原用户名创建桌面账号，设置至少 12 位的新密码。旧版浏览器登录状态和密钥不再使用，首次打开会清理旧设置中的凭据。请保留原浏览器站点数据以便读取题库、错题和复盘。
2. 在设置中分别录入新密钥，点击保存。首页的勾表示已保存。再次输入会替换，点「移除此账号的密钥」后保存可删除。真正撤销要在各供应商后台操作。
3. 同一 Mac 用户下的其他浏览器可登录同一桌面账号复用密钥。学习记录仍由各浏览器保存。没有云端同步，网页版账号不能授权桌面代理。
4. 服务端使用 scrypt 验证密码，密钥以 AES-256-GCM 加密。数据库与独立密钥文件位于本机用户的 `~/Library/Application Support/MeowTeach/`，均限制为当前系统用户访问。请勿分享或提交该目录。可读取整个目录的本机进程也能取得解密材料。无密码找回服务。旧版若手动配置过 `.env.local`，请在轮换后自行清除旧配置。
5. 选择在线模型时题目、作答或识题图片会发给对应厂商。DeepSeek 图片识题使用已配置的 Gemini 或 OpenAI。模型使用费由供应商收取。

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

## 🤝 参与贡献

欢迎提交 Issue、PR 或分享你的学科题库 JSON！请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源。
