---
name: skill-plugin-forge
description: >-
  Author, scaffold, validate, and harden reusable AI Agent Skills and
  Antigravity Plugins distilled from real software projects. Use when creating a
  new skill from scratch, turning project lessons into reusable skills,
  packaging skills and rules into a plugin, refactoring SKILL.md or plugin.json,
  or preparing skills for GitHub publication. For pre-install malware triage of
  untrusted third-party skills, use skill-inspector instead.
---

# Skill & Plugin Forge

将真实项目中的工程经验沉淀为结构规范、渐进加载、安全可控、可复用的 Agent Skill 或 Plugin 包。

## 适用边界

- **做单个可复用工作流** → 建独立 Skill（`skills/<kebab-name>/SKILL.md`）。
- **打包强耦合的多项能力**（Skill + Rule + Hook + MCP 配置需要一起开关）→ 建 Plugin（`plugins/<kebab-name>/plugin.json`）。
- **只是一两条代码规范** → 写进项目规则文件（如 `AGENTS.md` / `GEMINI.md`），不要过度封装成 Skill。

## 标准目录结构

```text
skills/<skill-name>/
├── SKILL.md          # 必填：YAML frontmatter + 精炼执行流程（推荐 <= 220 行，硬上限 420 行）
├── references/       # 按需加载：深度规范、协议契约、检查清单
├── scripts/          # 可选：零依赖只读校验脚本（优先 Python 标准库）
└── examples/         # 可选：最小输入/输出示例
```

若需要发布为 Plugin，清单骨架、顶层白名单与目录规范见 [plugin-manifest-checklist.md](./references/plugin-manifest-checklist.md)。

## 制作工作流（5 步闭环）

### 1. 提炼“不可替代”的项目经验
只保留真实踩坑后沉淀下来的硬约束，删掉大模型本就知道的通用常识：
- 写出**具体失效模式**（例如“模型看到模板里的 `null` 就放弃画图”“直接裸写 SVG 坐标导致标签重叠”）。
- 写出**对应硬不变量**（例如“禁止 3xx 自动跟随转发密钥”“正文引用编号与参考文献表 100% 闭环”）。
- 把长表格、模板和边缘场景下沉到 `references/`，确保主 `SKILL.md` 遵循渐进式披露（Progressive Disclosure）。

### 2. 编写高精准 Frontmatter
- `name`：全小写 `kebab-case`，与目录名完全一致，避免与全局已装 Skill/Plugin 重名（重名会被静默覆盖）。
- `description`：用第三人称清楚写明**做什么**、**何时触发**与**不适用边界**；严禁写宽泛劫持词（如“所有任务都适用”），避免误触发无关对话。

### 3. 设计内核与用户配置分离
- 核心规则与脚本保持只读、无状态、无硬编码个人路径或凭据。
- 用户偏好（主题、自定义词条、模型选择、开关状态）独立存放在用户配置层，升级核心能力不覆盖个人设置。
- 网页/应用类仓库同步维护版本规则：仅应用代码变更递增 SemVer 并更新变更日志，纯数据或文档/Skill 增补不误触应用版本。

### 4. 安全优先（面向静态扫描零高危）
在编写文档与脚本时直接遵守 [security-and-iteration-rubric.md](./references/security-and-iteration-rubric.md)：
- 辅助脚本只做**本地只读检查**，用 `ast.parse` 替代代码编译/执行原语，不发起网络请求、不调用外部 shell、不读取用户主目录凭据或全局配置。
- 文档中不放形似真实密钥的样例串，不写未锁版本的远程安装命令，不静默注册开机自启或修改宿主配置。
- 涉及发布、推送、删除、修改宿主环境或外部发送的动作，必须保留明确的用户确认门控。

### 5. 自动校验 + 有界自迭代（最多 2 轮）
1. 运行内置只读结构与卫生校验（路径相对于本 Skill 目录 `<skill-dir>`）：
   ```bash
   python3 <skill-dir>/scripts/validate_skill.py <path-to-skill-or-plugin-dir> --format json
   ```
2. 若本机安装了静态安全扫描器（如 SkillSpector），对完整候选目录执行只读静态扫描（`--no-llm --format json`），逐条复核并消除所有真实代码风险与文档疏漏。
3. 引入独立只读 Checker 复核：脚本边界条件、触发精准度、渐进披露、链接完整性与安全边界。
4. 发现问题只做定向返工，最多 2 轮；若仍有未解决阻断项，如实报告限制而不声称通过。

## 验收门控

发布或提交前必须逐项确认：
- [ ] `validate_skill.py` 返回退出码 `0`（frontmatter、链接、行数预算 `<= 220` 推荐/`<= 420` 硬上限、插件清单与目录规范、无 `__pycache__`/个人路径泄漏全过）。
- [ ] `SKILL.md` 保持精简，长材料已拆分至 `references/` 且全部从 `SKILL.md` 相对链接引用。
- [ ] 仓库中不含临时缓存（`__pycache__`、`.DS_Store`）、个人绝对路径、真实或伪密钥示例。
- [ ] 如目标环境要求安装前安全扫描，已记录实测静态扫描结果与目录摘要。
