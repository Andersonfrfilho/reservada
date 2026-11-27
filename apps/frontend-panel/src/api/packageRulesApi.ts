// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageDetails } from '../../../api/src/shared/booking/packageDetails.types';
import { request } from './http';

export type { AmenityIcon, BookingRules, PackageContent, PackageDetails, PackagePricing, PriceProfile, PricingMode, WeekdayPrice } from '../../../api/src/shared/booking/packageDetails.types';

export type RulesPackage = {
  readonly id: string;
  readonly category: 'lodging' | 'event';
  readonly name: string;
  readonly priceCents: number | null;
  readonly capacity: string;
  readonly isPaused: boolean;
  readonly photoUrl: string | null;
  readonly details: PackageDetails;
  readonly resourceIds: readonly string[];
  readonly holdsCheckoutDay: boolean;
};

export type BookableUnit = { readonly id: string; readonly key: string; readonly name: string; readonly packageIds: readonly string[] };

export type PackageRulesData = { readonly packages: readonly RulesPackage[]; readonly resources: readonly BookableUnit[] };

export type PackageRulesDraft = { readonly details: PackageDetails; readonly resourceIds: readonly string[]; readonly holdsCheckoutDay: boolean };

export function loadPackageRules(): Promise<PackageRulesData> {
  return request('/package-rules');
}

export function savePackageRules(params: { readonly packageId: string; readonly draft: PackageRulesDraft }): Promise<void> {
  return request(`/package-rules/${params.packageId}`, { method: 'PUT', body: params.draft });
}

export function listUnits(): Promise<BookableUnit[]> {
  return request('/units');
}

export function createUnit(name: string): Promise<BookableUnit> {
  return request('/units', { method: 'POST', body: { name } });
}

export function renameUnit(params: { readonly unitId: string; readonly name: string }): Promise<void> {
  return request(`/units/${params.unitId}`, { method: 'PATCH', body: { name: params.name } });
}

export function removeUnit(unitId: string): Promise<void> {
  return request(`/units/${unitId}`, { method: 'DELETE' });
}

export function uploadPackagePhoto(file: File): Promise<{ readonly url: string }> {
  const formData = new FormData();
  formData.append('file', file);
  return request('/catalog/images', { method: 'POST', formData });
}
