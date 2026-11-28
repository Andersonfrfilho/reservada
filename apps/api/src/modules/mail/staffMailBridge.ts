// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The staff user module is created before the application (and the mail service); the application plugs the senders in once they exist.
export type StaffPasswordResetEvent = { readonly tenantId: string; readonly email: string; readonly resetUrl: string };
export type StaffEmailChangeRequestedEvent = { readonly tenantId: string; readonly userId: string; readonly newEmail: string; readonly confirmUrl: string };
export type StaffEmailChangedEvent = { readonly tenantId: string; readonly userId: string; readonly previousEmail: string; readonly newEmail: string };

type StaffMailBridge = {
  passwordResetRequested: ((event: StaffPasswordResetEvent) => Promise<void>) | undefined;
  emailChangeRequested: ((event: StaffEmailChangeRequestedEvent) => Promise<void>) | undefined;
  emailChanged: ((event: StaffEmailChangedEvent) => Promise<void>) | undefined;
};

export const staffMailBridge: StaffMailBridge = { passwordResetRequested: undefined, emailChangeRequested: undefined, emailChanged: undefined };
