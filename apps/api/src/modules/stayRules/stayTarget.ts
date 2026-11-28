// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageView } from '@/modules/catalog/packages.service';
import type { StayTarget } from '@/shared/booking/stayRules';

export function stayTargetOf(item: Pick<PackageView, 'id' | 'name' | 'category' | 'details'>): StayTarget {
  return { packageId: item.id, packageName: item.name, kind: item.category, details: item.details };
}
