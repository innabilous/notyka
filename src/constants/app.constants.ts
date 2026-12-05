// Build metadata, injected by `next.config.mjs` from `package.json` and git
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0';
export const APP_GIT_HASH = process.env.NEXT_PUBLIC_GIT_HASH ?? 'local';
export const APP_BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? '';

/**
 * Shape version of the saved editor settings. Raise it whenever the settings shape changes:
 * older saved settings are then reset (no migrations before the first release)
 */
export const SETTINGS_VERSION = 1;
