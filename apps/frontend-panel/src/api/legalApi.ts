// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type LegalPageKind = 'privacy' | 'terms' | 'deletion';
export type LegalPlaceholder = { readonly name: string; readonly description: string };
export type StaffLegalPage = {
  readonly kind: LegalPageKind;
  readonly slug: string;
  readonly title: string;
  readonly isCustom: boolean;
  readonly body: string;
  readonly updatedOn: string;
  readonly updatedLabel: string;
  readonly templateMarkdown: string;
};
export type LegalPagesData = { readonly pages: readonly StaffLegalPage[]; readonly placeholders: readonly LegalPlaceholder[] };

export type DeletionRequestStatus = 'pending' | 'completed' | 'declined';
export type DeletionRequest = {
  readonly id: string;
  readonly status: DeletionRequestStatus;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly requestedAt: string;
  readonly deadlineOn: string;
  readonly resolvedAt: string | null;
};

export const getLegalPages = (): Promise<LegalPagesData> => request<LegalPagesData>('/settings/legal-pages');
export const saveLegalPage = (params: { readonly kind: LegalPageKind; readonly body: string }): Promise<StaffLegalPage> =>
  request<StaffLegalPage>(`/settings/legal-pages/${params.kind}`, { method: 'PUT', body: { body: params.body } });

export const listDeletionRequests = (): Promise<DeletionRequest[]> => request<DeletionRequest[]>('/data-deletion-requests');
export const resolveDeletionRequest = (params: { readonly id: string; readonly outcome: 'completed' | 'declined' }): Promise<void> =>
  request<void>(`/data-deletion-requests/${params.id}/resolve`, { method: 'POST', body: { outcome: params.outcome } });
