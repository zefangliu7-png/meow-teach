# Plugin Manifest & Packaging Checklist

在将一组强耦合的 Skill、Rule、Hook 或 MCP 配置封装为 Antigravity Plugin 时，按本清单逐项核对。

## 目录结构约定

仅创建实际用到的子目录，不留空目录：

```text
plugins/<plugin-dir>/
├── plugin.json          # 必填：插件清单（支持 JSONC）
├── README.md            # 面向人类阅读的说明（Agent 不会自动加载）
├── assets/logo.svg      # 可选：方形图标（>= 128x128，留约 10% 外边距）
├── rules/AGENTS.md      # 可选：无 frontmatter 的纯 Markdown，启用插件时常驻
├── skills/<name>/SKILL.md
├── agents/<agent>.md
├── hooks.json           # 可选：原生插件必须直接位于插件根目录
└── mcp_config.json      # 可选：MCP server 名称须带插件前缀防全局冲突
```

## 最小合法骨架

### `SKILL.md` Frontmatter 骨架
```yaml
---
name: my-kebab-skill
description: >-
  Concise third-person statement of what the skill does, concrete trigger
  conditions, and clear non-goals to avoid misfiring on unrelated prompts.
---
```

### `plugin.json` 清单骨架
```json
{
  "name": "my-plugin-kit",
  "displayName": "My Plugin Kit",
  "version": "1.0.0",
  "description": "One or two sentences explaining what this bundle does and who it is for.",
  "logo": "assets/logo.svg",
  "suggestedPrompts": [
    "First concrete starter task",
    "Second concrete starter task",
    "Third concrete starter task"
  ]
}
```

## `plugin.json` 允许的顶层字段

未知顶层字段会被加载器**静默丢弃**，不会报错也不会生效。仅使用以下字段：

| 字段 | 类型 | 关键约束 |
| :--- | :--- | :--- |
| `name` | `string` | 全局唯一 `kebab-case` 标识；冲突时先发现者胜出、后者被静默忽略 |
| `description` | `string` | 1–2 句话诚实描述功能与目标用户；随内容变更同步更新 |
| `displayName` | `string` | 可选，UI 卡片和菜单中的可读标题 |
| `version` | `string` | 可选，语义化版本号（SemVer） |
| `logo` | `string` | 可选，插件内相对路径（`.svg`/`.png`/`.jpg`/`.jpeg`/`.webp`）；绝对路径和 URL 会被静默拒绝 |
| `suggestedPrompts` | `string[]` | 可选，推荐恰好 3 条启动提示词（超出 3 条会被忽略） |
| `author` | `string \| object` | 可选，作者名或 `{ "name": "...", "url": "https://..." }` |
| `homepage` | `string` | 可选，`https://` 文档或主页 |
| `repository` | `string \| object` | 可选，`https://` 仓库地址或 `{ "type": "git", "url": "https://..." }` |
| `disabled` | `boolean` | 可选，默认关闭发布（用户已显式切换的偏好优先） |

## 常见踩坑防线

1. **目录名与 `name` 的区别**：管理链接 `customization://<dir>` 始终使用安装目录名 `<dir>`，而非 `plugin.json` 里的 `name`。
2. **原生插件的 `hooks.json` 位置**：必须直接放在插件根目录，不要藏在 `hooks/hooks.json` 下（除非仅面向第三方导入转换流程）。
3. **MCP 名称全局命名空间**：给插件附带的 MCP server 加 `<plugin-name>-` 前缀，避免 `search`、`db` 等通用名与其他插件冲突。
4. **单一职责原则**：一个插件围绕单一外部服务、单一文件类型或单一高频岗位收敛，避免把无关能力绑在一个开关里。
5. **不手改宿主 `config.json`**：启停、安装和卸载一律走 UI 链接或 CLI 规范入口，防止覆盖并发配置与权限记录。
