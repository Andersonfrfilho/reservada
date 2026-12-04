// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelPriceMismatch, ChannelTestStatus } from '@/api/channelConnectionApi';
import { formatCents } from '@/lib/format';

export const CHANNEL_TEST_MESSAGE: Readonly<Record<ChannelTestStatus, { readonly isOk: boolean; readonly message: (roomCount: number) => string }>> = {
  valid: { isOk: true, message: (roomCount) => `A Beds24 respondeu: ${roomCount} ${roomCount === 1 ? 'quarto encontrado' : 'quartos encontrados'}.` },
  rejected: { isOk: false, message: () => 'A Beds24 recusou o acesso. Gere um novo convite e conecte de novo.' },
  unreachable: { isOk: false, message: () => 'Não foi possível falar com a Beds24 agora. Tente de novo em instantes.' },
};

function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function describeMismatch(mismatch: ChannelPriceMismatch, packageName: string): string {
  const nights = `${mismatch.nights} ${mismatch.nights === 1 ? 'noite' : 'noites'}`;
  return `${packageName} · entrada em ${formatDay(mismatch.arrival)} (${nights}): o pacote custa ${formatCents(mismatch.productCents)} e a soma das diárias no portal dá ${formatCents(mismatch.channelCents)}.`;
}

export function describeUnpriced(arrival: string, packageName: string): string {
  return `${packageName} · entrada em ${formatDay(arrival)} fechada nos portais: o pacote está “sob consulta” nesse dia.`;
}
