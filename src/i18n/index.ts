import { en } from './en';
import { tr } from './tr';

export const supportedLocales = ['tr', 'en', 'ru', 'ko', 'zh-CN', 'zh-TW', 'es', 'pt-BR', 'de', 'ja', 'fr'] as const;
export type Locale = (typeof supportedLocales)[number];

const dictionaries: Partial<Record<Locale, typeof tr>> = { tr, en };

export const availableLocales = Object.keys(dictionaries) as Locale[];
export const labels: Partial<Record<Locale, string>> = { tr: 'Türkçe', en: 'English' };

export function messages(locale: Locale) {
  return dictionaries[locale] ?? en;
}

export type Messages = ReturnType<typeof messages>;
