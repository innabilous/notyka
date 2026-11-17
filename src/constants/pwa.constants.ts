export const APP_NAME = 'Notyka';
export const APP_FULL_NAME = 'Notyka — нотний редактор';
export const APP_DESCRIPTION = 'Редактор музичних нот та штампів на зображеннях';

// Brand colors of the generated icons and the browser chrome; they match the app's default surfaces
export const ICON_BACKGROUND = '#2563eb';
export const ICON_FOREGROUND = '#ffffff';
export const THEME_COLOR_DARK = '#121418';
export const THEME_COLOR_LIGHT = '#f8f9fa';
export const SPLASH_BACKGROUND = '#07080a';

// Sizes of the icons listed in the web manifest (installability needs 192 and 512)
export const PWA_ICON_SIZES = [192, 512] as const;
export type PwaIconSize = (typeof PWA_ICON_SIZES)[number];
