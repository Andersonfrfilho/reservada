// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The staff user module is created before the application (and the mail service); the application plugs the sender in once it exists.
export type StaffPasswordResetEvent = { readonly tenantId: string; readonly email: string; readonly resetUrl: string };

export const staffMailBridge: { passwordResetRequested: ((event: StaffPasswordResetEvent) => Promise<void>) | undefined } = { passwordResetRequested: undefined };
