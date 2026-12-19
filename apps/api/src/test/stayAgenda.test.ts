// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildStayIcs } from '../../../frontend-site/src/lib/stayCalendar';
import { describeCountdown, daysUntil, todayInSaoPaulo } from '../../../frontend-site/src/lib/stayCountdown';

// 23:30 of 2026-12-09 in São Paulo (UTC-3) is already 02:30 of 2026-12-10 in UTC.
const LATE_NIGHT_UTC = new Date('2026-12-10T02:30:00Z');
const MIDDAY = new Date('2026-12-10T15:00:00Z');

describe('contagem de dias até a estadia (America/Sao_Paulo)', () => {
  test('usa a data de São Paulo, não a do UTC', () => {
    expect(todayInSaoPaulo(LATE_NIGHT_UTC)).toBe('2026-12-09');
    expect(todayInSaoPaulo(MIDDAY)).toBe('2026-12-10');
  });

  test('hoje, amanhã, em dias e passado', () => {
    expect(describeCountdown({ checkIn: '2026-12-10', checkOut: '2026-12-12', now: MIDDAY })).toBe('É hoje');
    expect(describeCountdown({ checkIn: '2026-12-11', checkOut: '2026-12-13', now: MIDDAY })).toBe('Falta 1 dia: é amanhã');
    expect(describeCountdown({ checkIn: '2026-12-17', checkOut: null, now: MIDDAY })).toBe('Faltam 7 dias');
    expect(describeCountdown({ checkIn: '2026-12-01', checkOut: '2026-12-03', now: MIDDAY })).toBeUndefined();
  });

  test('estadia que já começou e ainda não terminou está em andamento', () => {
    expect(describeCountdown({ checkIn: '2026-12-08', checkOut: '2026-12-10', now: MIDDAY })).toBe('Estadia em andamento');
    expect(describeCountdown({ checkIn: '2026-12-08', checkOut: null, now: MIDDAY })).toBeUndefined();
  });

  test('de madrugada em UTC ainda faltam 1 dia pelo relógio de São Paulo', () => {
    expect(daysUntil({ isoDate: '2026-12-10', now: LATE_NIGHT_UTC })).toBe(1);
  });

  test('data inválida não gera contagem', () => {
    expect(describeCountdown({ checkIn: 'amanhã', checkOut: null, now: MIDDAY })).toBeUndefined();
  });
});

describe('arquivo .ics da estadia', () => {
  const PLACE = { siteName: 'Pousada Exemplo', locationLabel: 'Cidade Exemplo' };
  const ics = buildStayIcs({ code: 'RSV-AB12', packageName: 'Quarto Família', checkIn: '2026-12-11', checkOut: '2026-12-13', guests: 4, updatedAt: MIDDAY, ...PLACE });

  test('é um calendário válido, com CRLF e dias inteiros cobrindo o check-out', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('UID:RSV-AB12@reservada\r\n');
    expect(ics).toContain('DTSTAMP:20261210T150000Z\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261211\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20261214\r\n');
    expect(ics).toContain('SUMMARY:Pousada Exemplo · Quarto Família\r\n');
    expect(ics).toContain('DESCRIPTION:4 pessoas. Reserva RSV-AB12.\r\n');
  });

  test('evento de um dia só termina no dia seguinte e vírgulas são escapadas', () => {
    const single = buildStayIcs({ code: 'RSV-1', packageName: null, checkIn: '2026-12-31', checkOut: null, guests: 1, updatedAt: MIDDAY, ...PLACE });
    expect(single).toContain('DTEND;VALUE=DATE:20270101\r\n');
    expect(single).toContain('DESCRIPTION:1 pessoa. Reserva RSV-1.\r\n');
    expect(single).toContain('LOCATION:Pousada Exemplo\\, Cidade Exemplo');
  });

  test('ponto e vírgula e barra invertida do nome do pacote são escapados', () => {
    const escaped = buildStayIcs({ code: 'RSV-2', packageName: 'Chalé 1; vista\\mata', checkIn: '2026-12-11', checkOut: '2026-12-12', guests: 2, updatedAt: MIDDAY, ...PLACE });
    expect(escaped).toContain('SUMMARY:Pousada Exemplo · Chalé 1\\; vista\\\\mata\r\n');
  });

  test('nenhuma linha passa de 75 bytes e não há dado pessoal do hóspede', () => {
    const encoder = new TextEncoder();
    expect(ics.split('\r\n').every((line) => encoder.encode(line).length <= 75)).toBe(true);
    expect(ics).not.toMatch(/@(?!reservada)|\+55|\(\d{2}\)/);
  });
});
