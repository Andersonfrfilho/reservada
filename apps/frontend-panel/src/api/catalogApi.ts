// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';
import type { MenuItem, MenuItemInput, PackageInput, ServicePackage } from './types';

export function listMenuItems(): Promise<MenuItem[]> { return request('/menu-items'); }
export function createMenuItem(input: MenuItemInput): Promise<MenuItem> {
  return request('/menu-items', { method: 'POST', body: input });
}
export function updateMenuItem(id: string, input: MenuItemInput): Promise<MenuItem> {
  return request(`/menu-items/${id}`, { method: 'PUT', body: input });
}
export function deleteMenuItem(id: string): Promise<void> {
  return request(`/menu-items/${id}`, { method: 'DELETE' });
}
export function uploadMenuItemPhoto(id: string, file: File): Promise<MenuItem> {
  const formData = new FormData();
  formData.append('photo', file);
  return request(`/menu-items/${id}/photo`, { method: 'PUT', formData });
}
export function removeMenuItemPhoto(id: string): Promise<MenuItem> {
  return request(`/menu-items/${id}/photo`, { method: 'DELETE' });
}

export function listPackages(): Promise<ServicePackage[]> { return request('/packages'); }
export function createPackage(input: PackageInput): Promise<ServicePackage> {
  return request('/packages', { method: 'POST', body: input });
}
export function updatePackage(id: string, input: PackageInput): Promise<ServicePackage> {
  return request(`/packages/${id}`, { method: 'PUT', body: input });
}
export function deletePackage(id: string): Promise<void> {
  return request(`/packages/${id}`, { method: 'DELETE' });
}
