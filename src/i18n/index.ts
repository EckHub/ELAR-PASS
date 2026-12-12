import { en } from './en';
import { tr } from './tr';
import { step04En, step04Tr } from './step04';
import ru from './locales/ru.json';
import ko from './locales/ko.json';
import zhCN from './locales/zh-CN.json';
import zhTW from './locales/zh-TW.json';
import es from './locales/es.json';
import ptBR from './locales/pt-BR.json';
import de from './locales/de.json';
import ja from './locales/ja.json';
import fr from './locales/fr.json';

export const supportedLocales = ['tr', 'en', 'ru', 'ko', 'zh-CN', 'zh-TW', 'es', 'pt-BR', 'de', 'ja', 'fr'] as const;
export type Locale = (typeof supportedLocales)[number];

const dictionaries: Record<Locale, typeof tr & typeof step04En> = {
  tr: { ...tr, ...step04Tr },
  en: { ...en, ...step04En },
  ru, ko, 'zh-CN': zhCN, 'zh-TW': zhTW, es, 'pt-BR': ptBR, de, ja, fr,
};

export const availableLocales = supportedLocales;
export const labels: Record<Locale, string> = {
  tr: 'Türkçe', en: 'English', ru: 'Русский', ko: '한국어', 'zh-CN': '简体中文', 'zh-TW': '繁體中文',
  es: 'Español', 'pt-BR': 'Português (Brasil)', de: 'Deutsch', ja: '日本語', fr: 'Français',
};

export function messages(locale: Locale) {
  return dictionaries[locale] ?? dictionaries.en;
}

export type Messages = ReturnType<typeof messages>;
