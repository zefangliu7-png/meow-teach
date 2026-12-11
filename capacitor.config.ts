/**
 * Capacitor configuration for wrapping MeowTeach into native iOS (App Store)
 * and Android (Google Play) apps. See docs/APP_STORE_GUIDE.md for build steps.
 */
const config = {
  appId: 'com.meowteach.app',
  appName: '喵讲堂 MeowTeach',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
  },
};

export default config;
