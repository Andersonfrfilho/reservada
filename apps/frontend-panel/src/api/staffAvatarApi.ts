// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';
import { notifyAvatarChanged } from './avatarEvents';
import type { StaffUser } from './types';

// `staffId` undefined = the signed-in person's own photo.
export async function uploadStaffAvatar(params: { readonly staffId?: string; readonly file: File }): Promise<StaffUser> {
  const formData = new FormData();
  formData.append('file', params.file);
  const saved = await request<StaffUser>(params.staffId ? `/staff/${params.staffId}/avatar` : '/me/avatar', { method: 'PUT', formData });
  notifyAvatarChanged();
  return saved;
}

export async function removeStaffAvatar(staffId?: string): Promise<StaffUser> {
  const saved = await request<StaffUser>(staffId ? `/staff/${staffId}/avatar` : '/me/avatar', { method: 'DELETE' });
  notifyAvatarChanged();
  return saved;
}
