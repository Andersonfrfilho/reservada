// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SecurityDepositChannel } from './securityDeposit.constant';

// Who accepted and from where: the guest account (site, guest area) or the WhatsApp message id; IP and browser when the request came from one.
export type AcceptanceProof = {
  readonly channel: SecurityDepositChannel;
  readonly guestAccountId?: string | undefined;
  readonly ip?: string | undefined;
  readonly userAgent?: string | undefined;
  readonly messageId?: string | undefined;
};

export type PublicSecurityDepositTerm = { readonly version: string; readonly text: string; readonly amountCents: number; readonly cancellationDeadlineDays: number };

export type GuestSecurityDepositView = {
  readonly isRequired: boolean;
  readonly amountCents: number;
  readonly acceptedAt: string | null;
  // Present only while the term still waits for the guest.
  readonly term: { readonly version: string; readonly text: string } | null;
};

export type StaffSecurityDepositView = {
  readonly isRequired: boolean;
  readonly amountCents: number;
  // The deposit's own charge (the newest), for the team to refund or retain it; null before the term is accepted.
  readonly charge: { readonly id: string; readonly status: string; readonly amountCents: number; readonly refundedCents: number } | null;
  readonly acceptance: {
    readonly acceptedAt: string;
    readonly channel: SecurityDepositChannel;
    readonly termVersion: string;
    readonly termSha256: string;
    readonly ip: string | null;
    readonly userAgent: string | null;
    readonly isGuestAccount: boolean;
    // Short signed link to the exact text accepted.
    readonly termUrl: string;
  } | null;
};
