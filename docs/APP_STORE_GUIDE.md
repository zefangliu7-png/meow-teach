# 📱 部署与上架指南（Web PWA / iOS App Store / Google Play）

## 1. 部署为在线 PWA（推荐最快体验）

由于浏览器安全策略要求在 **HTTPS** 环境下才能使用麦克风语音识别和 PWA 安装，推荐使用以下任一平台免费部署：

- **Vercel**：导入 GitHub 仓库 → 框架自动识别为 `Vite` → 点击 Deploy。
- **Cloudflare Pages**：构建命令 `npm run build`，输出目录 `dist`。
- **手机端安装**：在 iOS Safari 中点击「分享 → 添加到主屏幕」；在 Android Chrome 中点击「安装应用」，即可获得近似原生 App 的全屏体验。

---

## 2. 打包为原生 iOS / Android 应用（Capacitor）

项目根目录已预置 `capacitor.config.ts`，只需 4 步即可生成原生工程并提交应用商城：

```bash
# 1. 构建 Web 产物
npm run build

# 2. 安装 Capacitor 原生桥接依赖
npm install @capacitor/core
npm install -D @capacitor/cli @capacitor/ios @capacitor/android

# 3. 添加 iOS / Android 平台
npx cap add ios
npx cap add android

# 4. 同步产物并打开 Xcode / Android Studio
npx cap sync
npx cap open ios      # 在 Xcode 中配置签名并上传 App Store Connect
npx cap open android  # 在 Android Studio 中构建 AAB 并上传 Google Play Console
```

### 原生麦克风权限配置提醒

- **iOS (`ios/App/App/Info.plist`)**：添加 `NSMicrophoneUsageDescription` 和 `NSSpeechRecognitionUsageDescription`，说明“用于语音讲题与实时转文字”。
- **Android (`android/app/src/main/AndroidManifest.xml`)**：确保包含 `<uses-permission android:name="android.permission.RECORD_AUDIO" />`。
