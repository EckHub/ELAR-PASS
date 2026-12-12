export const themes = ['blueViolet', 'dark', 'amoled'] as const;
export type Theme = (typeof themes)[number];
export const themePreference = (value?: string): Theme => themes.find(theme => theme === value) ?? 'blueViolet';
