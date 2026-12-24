---
name: macos-companion-app
description: >-
  Build lightweight, zero-dependency local web companion apps packaged as native
  macOS Swift WKWebView applications (floating HUDs, developer timelines, or
  plugin panels) with loopback-only HTTP/SSE backends, DNS-rebinding Host
  checks, secret redaction, custom URL deep links, and opt-in event-driven
  launchers. Use when turning a localhost web UI or log dashboard into a native
  macOS .app without Electron bloat.
---

# Lightweight Native macOS Companion App Blueprint

用「零第三方依赖 Node.js 本地服务 + ~250 行原生 Swift `WKWebView` 外壳」替代百兆级 Electron 打包，把本地开发面板、多 Agent 工作流时间线或插件伴生界面做成清爽、低功耗、安全可控的 macOS 原生桌面程序。

## 架构概览

```text
本地只读数据源（日志 / 状态 / 产物）
  └─▶ 127.0.0.1 Node.js HTTP + SSE 服务（零外部依赖）
        ├─ Host 白名单校验（防 DNS 重绑定）+ realpathSync 目录穿越防线
        ├─ statSync 轻量指纹增量检测（无 SSE 客户端时自动停止定时器）
        ├─ 输出前统一凭据脱敏（redact）+ 应用专属 /api/health 身份校验
        └─▶ 原生 Swift WKWebView .app（swiftc 直接编译，体积 < 2 MB）
              ├─ 菜单栏：始终置顶浮窗（⌘T）、刷新（⌘R）、自动弹出开关与完整编辑菜单
              ├─ 自动拉起/托管本地服务 + WKNavigationDelegate 同源锁定 + URL Scheme 深链
              └─ 可选（须用户明确确认）：NSWorkspace 事件监听按需唤醒
```

## 4 步构建与打包流程

### Step 1：实现严格回环的零依赖本地后端
详细安全不变量与空闲停表 SSE 模式见 [loopback-server-and-redaction.md](./references/loopback-server-and-redaction.md)：
- 写死监听 `'127.0.0.1'`，只读面板仅接受 `GET`（其余返回 `405`），**强制校验 `Host` 头**必须为 `127.0.0.1:<port>` 或 `localhost:<port>`（阻断恶意网页 DNS 重绑定窃取本地数据）。
- 静态文件用 `realpathSync` 确认严格位于 `publicDir + sep` 内；`/api/health` 返回含本应用唯一标识的 JSON（避免误接占用了同端口的其他本地服务）。
- 使用轻量 `statSync`（路径、大小、mtime、inode）指纹驱动 SSE 推送，在最后一个客户端断开时立即 `clearInterval` 实现空闲零功耗；所有摘要、路径和导出文本在聚合层统一过 `redact()`。

### Step 2：编写并编译原生 Swift `WKWebView` 壳
完整目录结构、`swiftc` / 临时签名命令、最小清单骨架与导航锁见 [swift-webview-packaging.md](./references/swift-webview-packaging.md)：
- 使用系统 `swiftc -O -framework Cocoa -framework WebKit` 编译二进制，配合 `iconutil -c icns` 生成图标。
- 在应用包清单中仅开启 `NSAllowsLocalNetworking`（严禁全局放开任意明文 HTTP），并注册专属 URL Scheme。
- 在 `WKNavigationDelegate` 中锁定只允许导航至本机回环源，外部链接转交系统浏览器；手动注册编辑菜单保证 `⌘C`/`⌘V`/`⌘A` 可用；窗口开启 `setFrameAutosaveName` 与 `⌘T` 置顶浮窗切换。

### Step 3：配置受控的服务托管生命周期
- 启动时先探测 `http://127.0.0.1:<port>/api/health` 并校验应用身份字段；若未运行再以子进程启动本地服务并轮询健康接口；退出时在 `applicationWillTerminate` 中优雅终止自身拉起的子进程。

### Step 4：按需添加事件驱动跟随唤醒（必须先获用户明确同意）
- 若用户明确希望“打开主应用时自动唤起伴生面板”，采用零轮询的 `NSWorkspace.didLaunchApplicationNotification` 监听：
  - 后台辅助进程设 `.prohibited` 隐藏 Dock 图标，对每个目标 Bundle ID 做 4 秒防抖，延迟 ~0.6 秒后以 `config.activates = false` 触发深链（浮现面板但不抢夺键盘焦点）。
  - 提供菜单栏勾选开关、纯文本状态文件与一键停用/卸载说明；**未经用户明确同意严禁静默安装任何登录自启项**。

## 验收门控

- [ ] 服务端测试覆盖：仅监听 `127.0.0.1`、非法 `Host` 返回 `403`、路径穿越返回 `400/404`、非 `GET` 返回 `405`、敏感模式全量脱敏、SSE 全断开后无残留活跃定时器。
- [ ] `.app` 启动、原生剪贴板快捷键、窗口位置记忆、`⌘T` 置顶、URL Scheme 深链与退出时清理子进程均实测通过。
- [ ] 若包含可选自动跟随唤醒组件，已提供开关与卸载路径，未静默启用持久化。
