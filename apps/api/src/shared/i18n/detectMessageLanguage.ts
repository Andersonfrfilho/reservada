// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { type SiteLocale } from './siteLocales';

const CHINESE_CHARACTERS = /[一-鿿]/;
// Words that only (or mostly) belong to one language; a word both Portuguese and Spanish ("reservar", "para") is left out on purpose.
const ENGLISH_WORDS = new Set([
  'hello', 'hi', 'hey', 'good', 'morning', 'afternoon', 'evening', 'i', 'we', 'would', 'like', 'want', 'book', 'booking', 'room', 'rooms', 'night', 'nights',
  'please', 'thanks', 'thank', 'you', 'price', 'prices', 'how', 'much', 'do', 'does', 'have', 'available', 'availability', 'is', 'are', 'the', 'for', 'can', 'could',
  'there', 'my', 'our', 'stay', 'people', 'adults', 'children', 'kids', 'dates', 'date', 'check', 'in', 'out', 'with', 'and', 'what', 'when', 'where', 'need', 'looking',
]);
const SPANISH_WORDS = new Set([
  'hola', 'buenos', 'buenas', 'dias', 'tardes', 'noches', 'quiero', 'quisiera', 'habitacion', 'habitaciones', 'noche', 'gracias', 'cuanto', 'cuesta', 'precio', 'precios',
  'tienen', 'disponible', 'disponibilidad', 'personas', 'ninos', 'fecha', 'fechas', 'necesito', 'gustaria', 'hay', 'el', 'los', 'las', 'estoy', 'somos', 'buen', 'dia',
  'tarde', 'por', 'favor', 'alojamiento', 'estancia', 'cuando', 'donde', 'como', 'tengo', 'tenemos', 'reservacion', 'una', 'unos',
]);
const PORTUGUESE_WORDS = new Set([
  'ola', 'oi', 'bom', 'boa', 'quero', 'gostaria', 'preciso', 'voces', 'voce', 'obrigado', 'obrigada', 'quanto', 'custa', 'diaria', 'vagas', 'tem', 'disponivel', 'pessoas',
  'criancas', 'nao', 'sim', 'uma', 'dia', 'dias', 'noite', 'noites', 'hospedagem', 'pousada', 'quarto', 'quartos', 'valor', 'valores', 'meu', 'minha', 'estou', 'somos',
  'tudo', 'bem', 'por', 'favor', 'queria', 'saber', 'pacote', 'pacotes', 'quando', 'onde', 'como', 'reserva',
]);
// Words that appear in two lists above cancel each other out.
const SHARED_WORDS = new Set([...SPANISH_WORDS].filter((word) => PORTUGUESE_WORDS.has(word)));

const LANGUAGE_CHOICES: Readonly<Record<string, SiteLocale>> = {
  portugues: 'pt-BR', portuguese: 'pt-BR', brasileiro: 'pt-BR', 'portugues brasileiro': 'pt-BR', 'portugues br': 'pt-BR',
  english: 'en', ingles: 'en', inglese: 'en', 英语: 'en', 英文: 'en',
  espanol: 'es', spanish: 'es', espanhol: 'es', castellano: 'es', 西班牙语: 'es', 西语: 'es',
  中文: 'zh-CN', 简体中文: 'zh-CN', 汉语: 'zh-CN', 普通话: 'zh-CN', chinese: 'zh-CN', chines: 'zh-CN', chino: 'zh-CN', mandarin: 'zh-CN',
};
const LANGUAGE_MENU_REQUESTS = new Set([
  'language', 'languages', 'idioma', 'idiomas', 'lingua', 'linguas', 'lengua', 'language idioma', 'idioma language', 'change language', 'mudar idioma', 'trocar idioma',
  'cambiar idioma', 'cambiar de idioma', '语言', '切换语言', '更换语言', '选择语言',
]);
export const LANGUAGE_CHOICE_KEYWORDS: readonly string[] = Object.keys(LANGUAGE_CHOICES);
export const LANGUAGE_MENU_KEYWORDS: readonly string[] = [...LANGUAGE_MENU_REQUESTS];
// The id the language list sends back when a row is tapped: `language_en`.
export const LANGUAGE_REPLY_PREFIX = 'language_';

export function normalizeLanguageText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function countWords(words: readonly string[], vocabulary: ReadonlySet<string>): number {
  return words.filter((word) => vocabulary.has(word) && !SHARED_WORDS.has(word)).length;
}

// The language of a free message: Chinese characters, then the language with the most distinctive words, ties and no signal → undefined.
export function detectMessageLanguage(text: string): SiteLocale | undefined {
  if (CHINESE_CHARACTERS.test(text)) return 'zh-CN';
  const hasSpanishMarks = /[¿¡ñ]/u.test(text.toLowerCase());
  const words = normalizeLanguageText(text).split(' ').filter((word) => word.length > 0);
  const scores: ReadonlyArray<readonly [SiteLocale, number]> = [
    ['en', countWords(words, ENGLISH_WORDS)],
    ['es', countWords(words, SPANISH_WORDS) + (hasSpanishMarks ? 2 : 0)],
    ['pt-BR', countWords(words, PORTUGUESE_WORDS)],
  ];
  const [best, runnerUp] = [...scores].sort((left, right) => right[1] - left[1]);
  if (!best || best[1] === 0) return undefined;
  if (runnerUp && runnerUp[1] === best[1]) return undefined;
  return best[0];
}

// "English", "Español", "中文", "Português" typed alone: an explicit switch, recognized at any point of the conversation.
export function parseLanguageChoice(text: string): SiteLocale | undefined {
  return LANGUAGE_CHOICES[normalizeLanguageText(text)];
}

// "Language", "Idioma", "语言" typed alone: the customer wants to pick a language.
export function isLanguageMenuRequest(text: string): boolean {
  return LANGUAGE_MENU_REQUESTS.has(normalizeLanguageText(text));
}

export function parseLanguageReplyId(replyId: string | undefined): SiteLocale | undefined {
  if (!replyId?.startsWith(LANGUAGE_REPLY_PREFIX)) return undefined;
  const code = replyId.slice(LANGUAGE_REPLY_PREFIX.length);
  return (['pt-BR', 'en', 'es', 'zh-CN'] as const).find((locale) => locale === code);
}
