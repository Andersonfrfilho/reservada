// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import writeExcelFile from 'write-excel-file/node';

import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

export const EXPORT_FORMAT = { CSV: 'csv', XLSX: 'xlsx' } as const;
export type ExportFormat = (typeof EXPORT_FORMAT)[keyof typeof EXPORT_FORMAT];

export const EXPORT_CELL_KIND = { TEXT: 'text', INTEGER: 'integer', MONEY: 'money', DATE: 'date', DATETIME: 'datetime' } as const;
type ExportCellKind = (typeof EXPORT_CELL_KIND)[keyof typeof EXPORT_CELL_KIND];

// `value`: text as shown on screen; integer as a number; money in cents (the sheet gets reais); date as `YYYY-MM-DD`; datetime as an ISO instant.
export type ExportColumn<TRow> = {
  readonly header: string;
  readonly kind: ExportCellKind;
  readonly width: number;
  readonly value: (row: TRow) => string | number | null | undefined;
};

export const CSV_BYTE_ORDER_MARK = '﻿';
export const CSV_SEPARATOR = ';';
const CSV_LINE_BREAK = '\r\n';
const FORMULA_TRIGGERS = ['=', '+', '-', '@', '\t', '\r'];
const DATE_TIME_FORMAT = 'dd/mm/yyyy hh:mm';
const DATE_FORMAT = 'dd/mm/yyyy';
const MONEY_FORMAT = '#,##0.00';
const ISO_DATE_LENGTH = 10;

// A cell that starts like a formula would run in Excel: the quote makes it text (OWASP CSV injection).
export function neutralizeFormula(text: string): string {
  return FORMULA_TRIGGERS.some((trigger) => text.startsWith(trigger)) ? `'${text}` : text;
}

function localParts(instant: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '00';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

function brazilianDate(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, ISO_DATE_LENGTH).split('-');
  return `${day}/${month}/${year}`;
}

function csvText(value: string | number | null | undefined, kind: ExportCellKind): string {
  if (value === null || value === undefined || value === '') return '';
  if (kind === EXPORT_CELL_KIND.MONEY) return (Number(value) / 100).toFixed(2).replace('.', ',');
  if (kind === EXPORT_CELL_KIND.INTEGER) return String(value);
  if (kind === EXPORT_CELL_KIND.DATE) return brazilianDate(String(value));
  if (kind === EXPORT_CELL_KIND.DATETIME) {
    const { date, time } = localParts(new Date(String(value)));
    return `${brazilianDate(date)} ${time}`;
  }
  return neutralizeFormula(String(value));
}

function escapeCsvField(text: string): string {
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvLine(fields: readonly string[]): string {
  return fields.map(escapeCsvField).join(CSV_SEPARATOR) + CSV_LINE_BREAK;
}

export function csvHeaderChunk<TRow>(columns: readonly ExportColumn<TRow>[]): string {
  return CSV_BYTE_ORDER_MARK + csvLine(columns.map((column) => neutralizeFormula(column.header)));
}

export function csvRowsChunk<TRow>(params: { readonly columns: readonly ExportColumn<TRow>[]; readonly rows: readonly TRow[] }): string {
  return params.rows.map((row) => csvLine(params.columns.map((column) => csvText(column.value(row), column.kind)))).join('');
}

// Excel stores dates without a zone: the business wall-clock goes in as if it were UTC, so every viewer sees the same time.
function wallClockDate(instant: string): Date {
  const { date, time } = localParts(new Date(instant));
  return new Date(`${date}T${time}:00Z`);
}

type SheetCell = { value: string | number | Date; type?: StringConstructor | NumberConstructor | DateConstructor; format?: string; fontWeight?: 'bold' } | null;

function sheetCell(value: string | number | null | undefined, kind: ExportCellKind): SheetCell {
  if (value === null || value === undefined || value === '') return null;
  if (kind === EXPORT_CELL_KIND.MONEY) return { value: Number(value) / 100, type: Number, format: MONEY_FORMAT };
  if (kind === EXPORT_CELL_KIND.INTEGER) return { value: Number(value), type: Number, format: '0' };
  if (kind === EXPORT_CELL_KIND.DATE) return { value: new Date(`${String(value).slice(0, ISO_DATE_LENGTH)}T00:00:00Z`), type: Date, format: DATE_FORMAT };
  if (kind === EXPORT_CELL_KIND.DATETIME) return { value: wallClockDate(String(value)), type: Date, format: DATE_TIME_FORMAT };
  return { value: neutralizeFormula(String(value)), type: String };
}

export async function buildXlsx<TRow>(params: { readonly columns: readonly ExportColumn<TRow>[]; readonly rows: readonly TRow[]; readonly sheetName: string }): Promise<Uint8Array> {
  const header: SheetCell[] = params.columns.map((column) => ({ value: neutralizeFormula(column.header), type: String, fontWeight: 'bold' }));
  const body = params.rows.map((row) => params.columns.map((column) => sheetCell(column.value(row), column.kind)));
  const file = writeExcelFile([{ data: [header, ...body], sheet: params.sheetName, columns: params.columns.map((column) => ({ width: column.width })), stickyRowsCount: 1 }]);
  return new Uint8Array(await file.toBuffer());
}
