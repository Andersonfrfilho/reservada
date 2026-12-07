import { describe, expect, test } from 'bun:test';

import { chooseQuickPicks, type QuickPick } from './dateRangeQuickPicks';

const day = (iso: string): Date => new Date(`${iso}T12:00:00`);
const pick = (kind: QuickPick['kind'], checkIn: string, checkOut: string): QuickPick => ({ kind, checkIn: day(checkIn), checkOut: day(checkOut), label: kind, icon: 'sun' });

describe('atalhos do seletor de datas', () => {
  const candidates = [pick('weekend', '2026-12-11', '2026-12-13'), pick('weekend', '2026-12-18', '2026-12-20'), pick('holiday', '2026-12-24', '2026-12-27'), pick('holiday', '2027-01-01', '2027-01-03')];
  test('oferece o primeiro fim de semana que o pacote vende, pulando o período fechado', () => {
    const chosen = chooseQuickPicks(candidates, (item) => item.checkIn >= day('2026-12-17'));
    expect(chosen[0]?.checkIn).toEqual(day('2026-12-18'));
    expect(chosen.filter((item) => item.kind === 'weekend')).toHaveLength(1);
  });
  test('não oferece feriado que o pacote recusa', () => {
    const chosen = chooseQuickPicks(candidates, (item) => item.kind === 'weekend');
    expect(chosen.every((item) => item.kind === 'weekend')).toBe(true);
  });
});
