// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Everything a card dispute answer needs about one reservation, read once when the owner asks for the dossier (never stored).
export type DisputeEvidence = {
  readonly company: { readonly name: string; readonly taxId: string | null };
  readonly generatedAt: Date;
  readonly timeZone: string;
  readonly reservation: {
    readonly code: string;
    readonly packageName: string | null;
    readonly checkIn: string;
    readonly checkOut: string | null;
    readonly guests: number;
    readonly statusLabel: string;
    readonly channel: string;
    readonly createdAt: Date;
    readonly totalCents: number | null;
  };
  readonly guest: {
    readonly name: string;
    readonly email: string | null;
    readonly phone: string;
    readonly documentLastDigits: string | null;
    readonly account: { readonly createdAt: Date; readonly isEmailVerified: boolean; readonly isPhoneVerified: boolean } | null;
  };
  readonly acceptance: {
    readonly acceptedAt: Date;
    readonly channel: string;
    readonly ip: string | null;
    readonly userAgent: string | null;
    readonly termVersion: string;
    readonly termSha256: string;
    readonly termText: string;
    readonly amountCents: number;
    readonly guestName: string;
    readonly guestEmail: string | null;
    readonly guestPhone: string;
  } | null;
  readonly charges: readonly {
    readonly purpose: string;
    readonly method: string;
    readonly amountCents: number;
    readonly refundedCents: number;
    readonly status: string;
    readonly providerPaymentId: string | null;
    readonly createdAt: Date;
    readonly updatedAt: Date;
  }[];
  readonly history: readonly { readonly at: Date; readonly action: string; readonly origin: string | null }[];
  // The proof of use: arrival (photo ID checked) and departure as the team recorded them.
  readonly stayRecords: readonly { readonly kind: 'check_in' | 'check_out'; readonly at: Date; readonly recordedBy: string; readonly isDocumentChecked: boolean; readonly note: string }[];
};
