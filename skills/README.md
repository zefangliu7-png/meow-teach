# 项目实战沉淀 · 插件与写作工程 Skills 套件

本目录收录从近期真实项目实战中提炼出的 **5 套独立、可复用、自带只读校验工具的 Agent Skills**，覆盖「**编写与封装插件/本地 AI 应用**」和「**可验证技术写作与制图流水线**」两大方向。

---

## 一、从现有项目提炼的五大插件化经验

| 经验主题 | 真实项目来源 | 核心痛点 | 沉淀出的可复用机制 |
| :--- | :--- | :--- | :--- |
| **1. Skill/Plugin 规范封装与安全治理** | Antigravity Customization 实践、多 Agent 协作闭环、SkillSpector 安全门禁、`meow-teach` 版本规范 | 大段 `SKILL.md` 撑爆上下文、宽泛触发词误激活、插件清单未知字段静默失效、脚本含隐患无法过审 | 渐进式披露（`SKILL.md` + `references/`）、内核与用户配置解耦、严格 `plugin.json` 白名单、有界 <=2 轮 Checker 闭环与只读结构/安全校验脚本 |
| **2. Spec 驱动的确定性工程 SVG 制图** | `meow-teach`（v0.1.0 → v1.5.1：`circuitRenderer`、`sceneDiagramRenderer`、`fbdRenderer`、`evaluator`） | 大模型裸写 SVG 坐标重叠/裁切、电工题误画成力学小车、JSON 模板 `null` 诱导不出图、题图脱节 | 判别联合 Spec DSL + 学科硬路由 + 画布分区与两遍自适应缩放 + 双向防错配/防误杀校验 + 1 轮纠偏重试 + 孤立“如图所示”自洽清理 |
| **3. 零信任本地优先加密同步与 AI 网关** | `meow-teach`（v1.0.0 → v1.5.0：`webModels`、`deckSync`、`cloud/worker.mjs`、`cloud/node-sync.mjs`、`server/proxy.mjs`） | 账号强绑单机、大陆访问海外节点受阻、密钥存明文或经 3xx 重定向泄漏、429 盲目重试风暴 | 客户端 PBKDF2 + AES-GCM-256 + `X-Revision` 零知识同步、IndexedDB 非导出 `CryptoKey`、大陆官方 CORS 直连、`redirect:'error'` + 429 分类冷却、Worker/Node SQLite 单实现双运行时 |
| **4. 零依赖本地伴生服务 + 原生 macOS 桌面壳** | `agent-hud-timeline`（`server.js`、`redact.js`、`AgentHUDApp.swift`、`AgentHUDWatcher.swift`） | Electron 包体臃肿、后台轮询耗电、本地面板误绑公网或受 DNS 重绑定泄漏日志凭据、忘记手动打开工具 | `127.0.0.1` + `Host` 校验只读 HTTP + `statSync` 指纹空闲自动停表 SSE + 输出前统一脱敏 + ~250 行原生 Swift `WKWebView` 打包与用户可控的 `NSWorkspace` 事件唤醒 |
| **5. Spec 驱动的可验证技术写作与出图** | 工程竞赛文献综述（122 篇引文闭环与 `verify_report.py`）、理工科期末指南 PDF、高清中文科研图表与实验报告精修 | 长文引用漏引/错号、前后口径打架、仿真冒充实测、实验数据被误改、表格断裂与 PDF 中文乱码 | 真相源 `SPEC` 唯一口径表 + 四级证据标签（`【计算】/【仿真】/【HIL】/【实测】`）+ 零依赖 Markdown 自动化验收脚本 + `@page`/KaTeX 印刷级 PDF 与高 DPI 中文 Matplotlib 规范 |

---

## 二、Skills 目录总览

| Skill | 入口文档 | 定位与触发场景 | 内置工具 / 参考文档 |
| :--- | :--- | :--- | :--- |
| **`skill-plugin-forge`** | [`skills/skill-plugin-forge/SKILL.md`](./skill-plugin-forge/SKILL.md) | 从项目经验提炼、编写、校验与打包 Skill / Antigravity Plugin | `scripts/validate_skill.py`、`references/plugin-manifest-checklist.md`、`references/security-and-iteration-rubric.md` |
| **`deterministic-svg-diagram`** | [`skills/deterministic-svg-diagram/SKILL.md`](./deterministic-svg-diagram/SKILL.md) | 理工科电路图、相量图、受力图与机构图的 Spec→SVG 确定性渲染与质检 | `scripts/check_svg_hygiene.py`、`references/spec-dsl-and-layout-rules.md`、`references/anti-mismatch-and-retry.md` |
| **`local-first-ai-gateway`** | [`skills/local-first-ai-gateway/SKILL.md`](./local-first-ai-gateway/SKILL.md) | 零信任端到端加密同步、本机非导出密钥库、大陆直连与 AI 网关安全加固 | `references/crypto-and-sync-protocol.md`、`references/gateway-hardening-checklist.md` |
| **`macos-companion-app`** | [`skills/macos-companion-app/SKILL.md`](./macos-companion-app/SKILL.md) | 零依赖 `127.0.0.1` 伴生服务 + 原生 Swift `WKWebView` 轻量 macOS 桌面封装 | `references/loopback-server-and-redaction.md`、`references/swift-webview-packaging.md` |
| **`verifiable-tech-writing`** | [`skills/verifiable-tech-writing/SKILL.md`](./verifiable-tech-writing/SKILL.md) | 学术文献综述、工程报告、实验报告防误改与印刷级 PDF / 中文科研图表流水线 | `scripts/verify_markdown_report.py`、`references/spec-and-evidence-tiers.md`、`references/print-pdf-and-cjk-charts.md` |

---

## 三、本地校验与安全安装

所有内置 Python 校验脚本均**仅使用 Python 3 标准库**，严格只读目标文件，无网络请求、无外部依赖：

```bash
# 1. 校验全部 Skill 目录的结构、链接与卫生规范（注意末尾斜杠仅匹配子目录）
python3 skills/skill-plugin-forge/scripts/validate_skill.py skills/*/ --format text

# 2. 检查 SVG 或含内联 SVG 的 HTML 卫生、安全向量与标注碰撞
python3 skills/deterministic-svg-diagram/scripts/check_svg_hygiene.py <file.svg|file.html>

# 3. 校验长文 Markdown 报告的表格结构、引文闭环与口径红线
python3 skills/verifiable-tech-writing/scripts/verify_markdown_report.py <report.md> [--rules <rules.json>]
```

如需将本仓库中的某个 Skill 安装到本机 Agent 环境，请先使用静态安全扫描工具（如 SkillSpector `--no-llm --format json`）完成复核并核对目录 SHA-256 摘要后再按本机安全入口启用。
