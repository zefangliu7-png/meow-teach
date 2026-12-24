# Native Swift WKWebView Packaging & Deep-Link Patterns

用少量 Swift 代码与 macOS 内置工具链构建无 Electron 膨胀的原生桌面伴生应用。

## 1. 最小 `.app` 目录布局与编译签名命令

```text
MyCompanion.app/
└── Contents/
    ├── Info.plist
    ├── MacOS/
    │   └── MyCompanion      # swiftc 编译产物
    └── Resources/
        └── AppIcon.icns     # iconutil 从 iconset 编译
```

```bash
# 编译优化后的原生 Swift 应用二进制
/usr/bin/swiftc -O -framework Cocoa -framework WebKit \
  AppMain.swift -o MyCompanion.app/Contents/MacOS/MyCompanion

# 生成应用图标并做本机临时签名（避免部分 macOS 版本启动拦截）
/usr/bin/iconutil -c icns AppIcon.iconset -o MyCompanion.app/Contents/Resources/AppIcon.icns
/usr/bin/codesign --force --deep --sign - MyCompanion.app
```

## 2. 最小 `Info.plist` 清单骨架

仅开启 `NSAllowsLocalNetworking`（**不要**开启全局 `NSAllowsArbitraryLoads`），并注册专属深链 Scheme：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key><string>My Companion</string>
  <key>CFBundleExecutable</key><string>MyCompanion</string>
  <key>CFBundleIdentifier</key><string>com.local.my-companion</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>CFBundleURLTypes</key>
  <array>
    <dict>
      <key>CFBundleURLName</key><string>My Companion Deep Link</string>
      <key>CFBundleURLSchemes</key><array><string>mycompanion</string></array>
    </dict>
  </array>
</dict>
</plist>
```

## 3. `WKWebView` 桌面体验与安全细节

- **同源导航锁定（`WKNavigationDelegate`）**：在 `decidePolicyFor navigationAction` 中仅允许 `http://127.0.0.1:<port>`（及 `about:blank`）在 `WKWebView` 内打开；其余 `https://` 外部链接取消内置导航并交由 `NSWorkspace.shared.open(url)` 用系统默认浏览器打开，阻断恶意内容在桌面壳内跳转。
- **完整原生菜单栏**：手动注册应用菜单与标准编辑菜单（撤销 `⌘Z`、剪切 `⌘X`、拷贝 `⌘C`、粘贴 `⌘V`、全选 `⌘A`），否则无 Storyboard 的纯代码 Swift 应用在 `WKWebView` 输入框中无法使用快捷键复制粘贴。
- **置顶浮窗切换（`⌘T`）**：在 `NSWindow.Level.floating` 与 `.normal` 之间切换并同步菜单项 `.state`。
- **窗口关闭与重新激活**：设 `window.isReleasedWhenClosed = false`，在 `applicationShouldHandleReopen` 中恢复显示窗口，点击 Dock 图标即可召回。
- **身份校验式服务托管**：启动时先请求 `http://127.0.0.1:<port>/api/health` 并**校验返回 JSON 中的应用专属 `app` 字段**（防止误连同端口的其他程序）；确认未运行后再以子进程拉起本地服务，退出时在 `applicationWillTerminate` 中终止自身拉起的子进程。

## 4. 事件驱动跟随唤醒的礼貌原则

若用户明确需要“启动主应用时自动打开伴生窗口”：
- 监听 `NSWorkspace.didLaunchApplicationNotification`，匹配目标应用的 `bundleIdentifier`，CPU 占用趋近于 0。
- 对同一 Bundle ID 加 4 秒防抖，延迟 ~0.6 秒后用 `NSWorkspace.OpenConfiguration` 且设置 `config.activates = false` 触发深链，确保伴生面板浮现而不抢走用户的输入焦点。
- 提供界面内开关和纯文本状态开关文件，允许随时一键关闭或卸载后台监听组件；在交付说明中写清所有安装路径与卸载方式。
