declare const __APP_VERSION__: string | undefined;

export const APP_VERSION_RAW =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.1';

export const APP_VERSION = `v${APP_VERSION_RAW}`;
