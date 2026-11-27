// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DatabaseExecutor } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';

export const SECURITY_AUDIT_ACTION = {
  GUEST_LOGIN_FAILED: 'guest.login_failed',
  GUEST_LOCKED: 'guest.locked',
  STAFF_LOCKOUT: 'staff.lockout',
} as const;
export type SecurityAuditAction = (typeof SECURITY_AUDIT_ACTION)[keyof typeof SECURITY_AUDIT_ACTION];

export type RecordSecurityEventParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly action: SecurityAuditAction;
  readonly actorKind: 'guest' | 'staff';
  readonly targetKind: string;
  readonly targetId: string;
  readonly ip: string | undefined;
  readonly metadata?: Record<string, unknown>;
};

// The actor is unknown by definition (nobody is signed in): the trail keeps the target, the address and the escalation level.
export async function recordSecurityEvent(params: RecordSecurityEventParams): Promise<void> {
  await params.executor.insert(auditEvents).values({
    tenantId: params.tenantId, actorKind: params.actorKind, actorId: null, action: params.action,
    targetKind: params.targetKind, targetId: params.targetId, ip: params.ip ?? null, metadata: params.metadata ?? {},
  });
}

export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}***@${domain.slice(0, 1)}***`;
}
