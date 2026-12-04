// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const STAY_RECORD_KIND = { CHECK_IN: 'check_in', CHECK_OUT: 'check_out' } as const;
export type StayRecordKind = (typeof STAY_RECORD_KIND)[keyof typeof STAY_RECORD_KIND];
export const STAY_RECORD_KINDS = [STAY_RECORD_KIND.CHECK_IN, STAY_RECORD_KIND.CHECK_OUT] as const;
export const STAY_RECORD_NOTE_MAXIMUM = 300;

// One arrival or departure, as the team recorded it: when, by whom (the staff id, never shown as such), whether the photo ID was checked, and a short note.
export type StayRecord = {
  readonly kind: StayRecordKind;
  readonly recordedAt: string;
  readonly recordedBy: string | null;
  readonly isDocumentChecked: boolean;
  readonly note: string;
};
