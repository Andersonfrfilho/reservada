// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes, randomUUID } from 'node:crypto';

import { accountChallenges, users } from '@adatechnology/user-module/schema';
import { and, desc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import type { MailService } from '@/modules/mail/mail.service';
import { staffMailBridge } from '@/modules/mail/staffMailBridge';
import { maskEmail } from '@/modules/security/securityAudit';

const EMAIL_CHANGE_KIND = 'email_change';
const EMAIL_CHANGED_NOTICE_KIND = 'email_changed_notice';
const EXPIRES_TEXT = '24 horas';

async function nameOf(params: { readonly database: Database; readonly userId: string }): Promise<string> {
  const [row] = await params.database.select({ name: users.name }).from(users).where(eq(users.id, params.userId));
  return (row?.name ?? '').trim().split(/\s+/)[0] ?? '';
}

// The module only hands the address and the link: the mail goes to the row of the challenge, which carries the NEW address (not the account's current one).
export function registerStaffAccountMail(params: { readonly database: Database; readonly mail: MailService; readonly panelOrigin: string }): void {
  const { database, mail } = params;
  staffMailBridge.emailChangeRequested = async (event) => {
    const [challenge] = await database.select({ id: accountChallenges.id }).from(accountChallenges)
      .where(and(eq(accountChallenges.userId, event.userId), eq(accountChallenges.kind, EMAIL_CHANGE_KIND), eq(accountChallenges.target, event.newEmail)))
      .orderBy(desc(accountChallenges.createdAt)).limit(1);
    if (!challenge) return;
    await mail.sendAccountMail({
      tenantId: event.tenantId, recipientId: challenge.id, templateKey: MAIL_TEMPLATE_KEY.STAFF_EMAIL_CHANGE_CONFIRMATION, dedupeKey: `mail:staff-email-change:${challenge.id}`,
      variables: { name: await nameOf({ database, userId: event.userId }), expiresText: EXPIRES_TEXT }, button: { label: 'Confirmar novo e-mail', url: event.confirmUrl },
    });
  };
  // A consumed challenge row is the pointer the recipient resolver reads: it carries the OLD address.
  staffMailBridge.emailChanged = async (event) => {
    const now = new Date();
    const row = {
      id: randomUUID(), attempts: 0, createdAt: now, userId: event.userId, kind: EMAIL_CHANGED_NOTICE_KIND, secretHash: randomBytes(32).toString('hex'), target: event.previousEmail, expiresAt: now, consumedAt: now,
    };
    const [notice] = await database.insert(accountChallenges).values(row).returning({ id: accountChallenges.id });
    if (!notice) return;
    await mail.sendAccountMail({
      tenantId: event.tenantId, recipientId: notice.id, templateKey: MAIL_TEMPLATE_KEY.STAFF_EMAIL_CHANGED, dedupeKey: `mail:staff-email-changed:${notice.id}`,
      variables: { name: await nameOf({ database, userId: event.userId }), newEmailMasked: maskEmail(event.newEmail) }, button: { label: 'Abrir o painel', url: `${params.panelOrigin.replace(/\/$/, '')}/painel` },
    });
  };
}
