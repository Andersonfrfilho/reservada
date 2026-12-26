// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelPriceMismatch, ChannelPropertyFailure, ChannelRoomCreation, ChannelTestStatus } from '@/api/channelConnectionApi';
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

// What did not go through, property by property; empty when everything did.
export function describeFailures(failures: readonly ChannelPropertyFailure[]): string {
  return failures.map((failure) => `Propriedade ${failure.propertyId}: ${failure.message}`).join(' ');
}

function countRooms(count: number): string {
  return count === 1 ? '1 quarto' : `${count} quartos`;
}

// The toast after "Criar quartos na Beds24": what was created, what was linked to a room that already existed, what is left to link by hand.
export function describeRoomCreation(outcome: Pick<ChannelRoomCreation, 'createdCount' | 'linkedExistingCount' | 'unmatchedPackageIds'>): { readonly isOk: boolean; readonly message: string } {
  const parts = [
    ...(outcome.createdCount > 0 ? [`${countRooms(outcome.createdCount)} ${outcome.createdCount === 1 ? 'criado' : 'criados'} e ${outcome.createdCount === 1 ? 'ligado' : 'ligados'}`] : []),
    ...(outcome.linkedExistingCount > 0 ? [`${countRooms(outcome.linkedExistingCount)} que já ${outcome.linkedExistingCount === 1 ? 'existia ligado' : 'existiam ligados'} pelo nome`] : []),
  ];
  const left = outcome.unmatchedPackageIds.length;
  if (left > 0) return { isOk: false, message: `${parts.length > 0 ? `${parts.join(' e ')}. ` : ''}${left === 1 ? '1 unidade ficou' : `${left} unidades ficaram`} sem quarto: escolha o quarto na lista.` };
  if (parts.length === 0) return { isOk: true, message: 'Todas as unidades de hospedagem já têm quarto na Beds24.' };
  return { isOk: true, message: `${parts.join(' e ')}. As datas e os preços seguem em cerca de 1 minuto.` };
}
