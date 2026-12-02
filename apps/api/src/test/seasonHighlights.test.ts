// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { upcomingSeasonHighlights } from '@/shared/booking/seasonHighlights';
import type { BookingSeason } from '@/shared/booking/stayRules.types';

function season(overrides: Partial<BookingSeason>): BookingSeason {
  return {
    id: 's1', name: 'Verão', startsOn: '2026-12-15', endsOn: '2027-02-28', packageIds: [], startWeekdays: [], endWeekday: null, nights: null, minNights: null,
    pricing: null, notice: 'Entrada quarta, quinta ou sexta', campaignLine: '', isActive: true, ...overrides,
  };
}

describe('upcomingSeasonHighlights', () => {
  test('shows a season that starts within the lead days and while it runs, never after its end', () => {
    expect(upcomingSeasonHighlights({ seasons: [season({})], today: '2026-11-29' })).toHaveLength(1);
    expect(upcomingSeasonHighlights({ seasons: [season({})], today: '2027-01-10' })).toHaveLength(1);
    expect(upcomingSeasonHighlights({ seasons: [season({})], today: '2027-03-01' })).toHaveLength(0);
  });

  test('waits until the season is within the lead days (60 by default, configurable)', () => {
    expect(upcomingSeasonHighlights({ seasons: [season({})], today: '2026-10-01' })).toHaveLength(0);
    expect(upcomingSeasonHighlights({ seasons: [season({})], today: '2026-10-01', leadDays: 90 })).toHaveLength(1);
  });

  test('needs a notice or a campaign line and an active season', () => {
    expect(upcomingSeasonHighlights({ seasons: [season({ notice: '' })], today: '2026-11-29' })).toHaveLength(0);
    expect(upcomingSeasonHighlights({ seasons: [season({ notice: '', campaignLine: 'Aproveite: válido até o Carnaval' })], today: '2026-11-29' })[0]?.campaignLine).toBe('Aproveite: válido até o Carnaval');
    expect(upcomingSeasonHighlights({ seasons: [season({ isActive: false })], today: '2026-11-29' })).toHaveLength(0);
  });

  test('filters by package and orders by start date', () => {
    const seasons = [season({ id: 'b', startsOn: '2027-01-02', packageIds: ['loft'] }), season({ id: 'a', startsOn: '2026-12-20' })];
    expect(upcomingSeasonHighlights({ seasons, today: '2026-12-21', packageId: 'chale' }).map((item) => item.seasonId)).toEqual(['a']);
    expect(upcomingSeasonHighlights({ seasons, today: '2026-12-21' }).map((item) => item.seasonId)).toEqual(['a', 'b']);
  });
});
