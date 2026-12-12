declare const __APP_VERSION__: string | undefined;

export const APP_VERSION_RAW =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '1.3.2';

export const APP_VERSION = `v${APP_VERSION_RAW}`;
