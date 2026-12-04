// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FiscalSettingsView } from './fiscalSettings.service';

// The local calendar day of the company, the date the city records the note under.
export function localDateOf(params: { readonly at: Date; readonly timeZone: string }): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: params.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(params.at);
}

function brazilianDate(isoDate: string | null): string {
  if (!isoDate) return '';
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

// Only the reservation's code, package and dates: no name, document or contact of the guest goes in the free text of the note.
export function buildInvoiceObservations(params: { readonly code: string; readonly packageName: string | null; readonly checkIn: string | null; readonly checkOut: string | null }): string {
  const dates = params.checkIn ? ` · ${brazilianDate(params.checkIn)}${params.checkOut ? ` a ${brazilianDate(params.checkOut)}` : ''}` : '';
  return `Reserva ${params.code}${params.packageName ? ` · ${params.packageName}` : ''}${dates}`.slice(0, 500);
}

// The ISS of the company and, when filled, the tax reform codes; federal retentions stay at zero (a company that needs them sets them at the provider).
export function buildInvoiceTaxes(settings: Pick<FiscalSettingsView, 'issRate' | 'isIssRetained' | 'nbsCode' | 'taxSituationCode' | 'taxClassificationCode' | 'operationIndicatorCode'>): Record<string, string | number | boolean> {
  const taxes: Record<string, string | number | boolean> = { retainIss: settings.isIssRetained, iss: settings.issRate, cofins: 0, csll: 0, inss: 0, ir: 0, pis: 0 };
  if (settings.nbsCode) taxes['nbsCode'] = settings.nbsCode;
  if (settings.taxSituationCode) taxes['taxSituationCode'] = settings.taxSituationCode;
  if (settings.taxClassificationCode) taxes['taxClassificationCode'] = settings.taxClassificationCode;
  if (settings.operationIndicatorCode) taxes['operationIndicatorCode'] = settings.operationIndicatorCode;
  return taxes;
}
