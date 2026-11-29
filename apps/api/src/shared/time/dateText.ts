// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizeText } from '@/shared/text/normalizeText';

// Month names and abbreviations of the site languages (without accents); the same word never names two different months.
const MONTH_BY_NAME: Readonly<Record<string, number>> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4, maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7,
  agosto: 8, ago: 8, setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
  january: 1, february: 2, feb: 2, march: 3, april: 4, apr: 4, may: 5, june: 6, july: 7, august: 8, aug: 8,
  september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, december: 12, dec: 12,
  enero: 1, ene: 1, febrero: 2, marzo: 3, mayo: 5, junio: 6, julio: 7, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12, dic: 12,
};
const MONTH_WORDS = Object.keys(MONTH_BY_NAME).sort((left, right) => right.length - left.length).join('|');
const DAY_FIRST = new RegExp(`^(?:dia |el |on |the )?(\\d{1,2})(?:st|nd|rd|th)?(?: de| del| of)? (${MONTH_WORDS})(?:(?: de| del| of| ,)? (\\d{4}|\\d{2}))?$`);
const MONTH_FIRST = new RegExp(`^(${MONTH_WORDS}) (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}|\\d{2}))?$`);
const CHINESE_DATE = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]?$/;

function format(params: { readonly day: string; readonly month: number; readonly year: string | undefined }): string {
  const base = `${params.day.padStart(2, '0')}/${String(params.month).padStart(2, '0')}`;
  return params.year === undefined ? base : `${base}/${params.year}`;
}

// "03 de Janeiro", "dia 3 de jan", "3 de janeiro de 2027", "January 3rd", "3月1日" → "03/01" or "03/01/2027" (the form the flow's date question reads).
// Only a message that is entirely a date is rewritten; a number-only or day/month answer is left to the flow's own parser.
export function dateTextToSlashForm(text: string): string | undefined {
  const chinese = CHINESE_DATE.exec(text.trim().replace(/\s+/g, ''));
  if (chinese) return format({ day: chinese[3] ?? '', month: Number(chinese[2]), year: chinese[1] });
  const normalized = normalizeText(text);
  const dayFirst = DAY_FIRST.exec(normalized);
  if (dayFirst) return format({ day: dayFirst[1] ?? '', month: MONTH_BY_NAME[dayFirst[2] ?? ''] ?? 0, year: dayFirst[3] });
  const monthFirst = MONTH_FIRST.exec(normalized);
  if (monthFirst) return format({ day: monthFirst[2] ?? '', month: MONTH_BY_NAME[monthFirst[1] ?? ''] ?? 0, year: monthFirst[3] });
  return undefined;
}
