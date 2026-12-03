// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

// Carnaval and Corpus Christi are optional points: each company decides whether they are holidays for its prices and dates.
export const holidaySettingsSchema = z.object({
  includeOptionalNationalHolidays: z.boolean().default(false),
});

export type HolidaySettings = z.infer<typeof holidaySettingsSchema>;
export type StoredHolidaySettings = z.input<typeof holidaySettingsSchema>;

export function resolveHolidaySettings(stored?: StoredHolidaySettings | undefined): HolidaySettings {
  const parsed = holidaySettingsSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : holidaySettingsSchema.parse({});
}
