// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationModule } from '@adatechnology/notification-module';

import { STAFF_STATUS, hasPermission } from '@/modules/staff/shared/permissions.constant';
import type { StaffListItem } from '@/modules/staff/staffUsers.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { CATEGORY_PERMISSION, STAFF_NOTICE_CHANNEL, STAFF_NOTICE_PUSH_CHANNEL, STAFF_NOTICE_TEMPLATE_KEY, type StaffNotificationCategory } from './staffNotification.constant';

const logger = createLogger('staff-notification');

export type NotifyStaffParams = {
  readonly tenantId: string;
  readonly category: StaffNotificationCategory;
  readonly title: string;
  readonly link: string;
  readonly message?: string;
  // One notice per staff member for the same key, however many times the event repeats.
  readonly dedupeKey?: string;
  // Only this person (still needs the category's permission), for a notice about their own thing.
  readonly recipientUserId?: string;
};

export type NotifyStaff = (params: NotifyStaffParams) => Promise<void>;

type StaffDirectory = { list(tenantId: string): Promise<readonly StaffListItem[]> };

// Best effort: a failed notice is logged (ids only) and never breaks the booking, order or conversation that caused it.
export class StaffNotifier {
  private readonly ensuredTenants = new Set<string>();

  // `isPushEnabled`: the push driver is configured; a member without a registered browser simply gets the inbox notice.
  constructor(private readonly notification: NotificationModule, private readonly staff: StaffDirectory, private readonly isPushEnabled = false) {}

  readonly notifyStaff: NotifyStaff = async (params) => {
    try {
      await this.ensureTemplate(params.tenantId);
      const recipients = (await this.staff.list(params.tenantId))
        .filter((member) => (params.recipientUserId === undefined || member.id === params.recipientUserId) && member.status === STAFF_STATUS.ACTIVE && hasPermission({ role: member.role, permission: CATEGORY_PERMISSION[params.category] }));
      const results = await Promise.allSettled(recipients.map((member) => this.send({ params, recipientUserId: member.id })));
      for (const result of results) if (result.status === 'rejected') logger.warn('staff notice not delivered', { category: params.category, error: describeError(result.reason) });
    } catch (error: unknown) {
      logger.warn('staff notice failed', { category: params.category, error: describeError(error) });
    }
  };

  private async send(request: { readonly params: NotifyStaffParams; readonly recipientUserId: string }): Promise<void> {
    const { params, recipientUserId } = request;
    await this.notification.useCases.sendNotification.execute({
      companyId: params.tenantId, recipientUserId, category: params.category, templateKey: STAFF_NOTICE_TEMPLATE_KEY,
      payload: { title: params.title, message: params.message ?? '', link: params.link },
      channels: this.isPushEnabled ? [STAFF_NOTICE_CHANNEL, STAFF_NOTICE_PUSH_CHANNEL] : [STAFF_NOTICE_CHANNEL],
      ...(params.dedupeKey ? { dedupeKey: `${params.dedupeKey}:${recipientUserId}` } : {}),
    });
  }

  private async ensureTemplate(tenantId: string): Promise<void> {
    if (this.ensuredTenants.has(tenantId)) return;
    await this.notification.useCases.ensureTemplateDefinitions.execute({ companyId: tenantId });
    this.ensuredTenants.add(tenantId);
  }
}
