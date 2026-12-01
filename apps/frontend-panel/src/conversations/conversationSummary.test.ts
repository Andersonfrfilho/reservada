// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import type { ConversationSummary } from '@adatechnology/conversations-ui';

import { formatCents } from '@/lib/format';

import { toSummaryEntries } from './conversationSummary';

const waiting = { waitingHuman: true } as ConversationSummary;
const labelled = (context: Record<string, unknown>, conversation = waiting) =>
  Object.fromEntries(toSummaryEntries({ conversation, context }).map((entry) => [entry.label, entry.value]));

describe('what the robot collected, in the side box', () => {
  test('a lodging search lists type, package, dates with weekday, party, pet, coupon, occasion and the reason', () => {
    expect(labelled({
      reservationKind: 'lodging', packageName: 'Chalé Ipê', checkIn: '2026-12-23', checkOut: '2026-12-26', adults: 2, children: 2, childrenAges: [4, 9],
      hasPet: 'yes', couponCode: 'NATAL10', occasionKind: 'birthday', occasionNote: 'da Ana', guestName: 'Maria',
    })).toEqual({
      Tipo: 'Hospedagem', Pacote: 'Chalé Ipê', Entrada: 'qua 23/12', Saída: 'sáb 26/12', Adultos: '2', Crianças: '2 crianças (4, 9 anos)', Pet: 'Sim', Cupom: 'NATAL10',
      Ocasião: 'Aniversário (da Ana)', Nome: 'Maria', 'Motivo do atendimento': 'Pediu para falar com a equipe',
    });
  });

  test('a finished request also shows the option, crib, extra, e-mail, notes, value, code and situation', () => {
    expect(labelled({
      reservationKind: 'lodging', packageName: 'Chalé Ipê', checkIn: '2026-12-23', checkOut: '2026-12-26', adults: 2, children: 1, childrenAges: [0], cribsNeeded: 1,
      priceOptionLabel: 'Casal com bebê', addonLabel: 'Cesta de café', guestName: 'Maria', guestEmail: 'maria@exemplo.test', notes: 'Chegamos tarde',
      estimatedPriceCents: 675_000, reservationCode: 'RES-ABC123', reservationStatus: 'pending',
    }, { waitingHuman: false } as ConversationSummary)).toEqual({
      Tipo: 'Hospedagem', Pacote: 'Chalé Ipê', Entrada: 'qua 23/12', Saída: 'sáb 26/12', Adultos: '2', Crianças: '1 criança (<1 ano)', Berço: 'Sim',
      Opção: 'Casal com bebê', Opcional: 'Cesta de café', Nome: 'Maria', 'E-mail': 'maria@exemplo.test', Observação: 'Chegamos tarde',
      'Valor estimado': formatCents(675_000), Código: 'RES-ABC123', Situação: 'Pré-reserva',
    });
  });

  test('empty items are hidden and nothing shows without a label', () => {
    const entries = toSummaryEntries({ conversation: waiting, context: { reservationKind: 'lodging', checkIn: '2026-12-23', checkOut: null, adults: null, packageId: null, invalidCount: 1, checkPassed: false, datesKnown: false } });
    expect(entries.map((entry) => entry.label)).toEqual(['Tipo', 'Pacote', 'Entrada', 'Motivo do atendimento']);
    expect(entries.every((entry) => entry.label.trim() !== '' && entry.value)).toBe(true);
  });

  test('an event shows one date and no children when there are none', () => {
    expect(labelled({ reservationKind: 'event', checkIn: '2026-12-12', adults: 30, children: 0 }, { waitingHuman: false } as ConversationSummary))
      .toEqual({ Tipo: 'Evento', Pacote: 'A definir', Data: 'sáb 12/12', Adultos: '30', Crianças: 'Nenhuma' });
  });

  test('a conversation with nothing collected and no handoff has no entries', () => {
    expect(toSummaryEntries({ conversation: { waitingHuman: false } as ConversationSummary, context: { welcomed: true, invalidCount: 0 } })).toEqual([]);
  });

  test('a table booking and an advance order keep their own labels', () => {
    expect(labelled({ tableDate: '2026-12-12', tableTime: '19:30', tablePeople: 4 }, { waitingHuman: false } as ConversationSummary))
      .toEqual({ Tipo: 'Mesa no restaurante', Dia: 'sáb 12/12', Horário: '19:30', Pessoas: '4' });
    expect(labelled({ orderDate: '2026-12-12', orderItems: [{ name: 'Feijoada', priceCents: 5000, quantity: 2 }] }, { waitingHuman: false } as ConversationSummary).Itens).toBe('2x Feijoada');
  });
});
