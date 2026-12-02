// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMoney } from '@/shared/text/formatters';

export type OfferedPackage = {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  // Estimate for the asked dates and group; undefined when the package has no per-stay price.
  readonly estimateCents: number | undefined;
  readonly fromCents: number | null;
};

export type OfferRequest = {
  readonly checkIn: string | undefined;
  readonly checkOut: string | undefined;
  readonly adults: number | undefined;
  readonly children: number | undefined;
};

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const DAY_MILLISECONDS = 86_400_000;

function shortDate(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)).getUTCDay()];
  return `${weekday} ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut.slice(0, 10)}T00:00:00Z`) - Date.parse(`${checkIn.slice(0, 10)}T00:00:00Z`)) / DAY_MILLISECONDS);
}

const counted = (amount: number, one: string, many: string): string => `${amount} ${amount === 1 ? one : many}`;

function describeRequest(request: OfferRequest): string | undefined {
  const parts: string[] = [];
  if (request.checkIn && request.checkOut) {
    const nights = nightsBetween(request.checkIn, request.checkOut);
    parts.push(`*${shortDate(request.checkIn)} a ${shortDate(request.checkOut)}*${nights > 0 ? ` (${counted(nights, 'noite', 'noites')})` : ''}`);
  } else if (request.checkIn) {
    parts.push(`*${shortDate(request.checkIn)}*`);
  }
  if (request.adults !== undefined) parts.push(counted(request.adults, 'adulto', 'adultos'));
  if (request.children !== undefined && request.children > 0) parts.push(counted(request.children, 'criança', 'crianças'));
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

function describePrice(item: OfferedPackage): string {
  if (item.estimateCents !== undefined) return `💰 ${formatMoney(item.estimateCents)} para essas datas`;
  if (item.fromCents !== null) return `💰 A partir de ${formatMoney(item.fromCents)}`;
  return '💰 Valor sob consulta';
}

// The message the team sends to a guest who did not pick a package: what fits the dates and the group, with the link of each.
export function buildPackageOfferText(params: { readonly request: OfferRequest; readonly packages: readonly OfferedPackage[] }): string {
  const asked = describeRequest(params.request);
  const intro = asked ? `Separei as opções disponíveis para ${asked}:` : 'Separei as nossas opções de hospedagem:';
  const blocks = params.packages.map((item) => `🏡 *${item.name}*\n${describePrice(item)}\n🔗 ${item.url}`);
  return [intro, ...blocks, 'O valor final é confirmado pela nossa equipe. Qual delas você prefere?'].join('\n\n');
}
