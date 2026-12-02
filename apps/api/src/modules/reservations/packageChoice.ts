// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/infra/database/schema';
import { isUndecidedPackageAllowed } from '@/modules/tenants/companySwitches';
import { ValidationError } from '@/shared/errors/AppError';

export const PACKAGE_REQUIRED_MESSAGE = 'Escolha um pacote para continuar';

// A company that turned "Ainda não sei" off takes no public request without a package, even from an older site or client.
export function assertPackageChosen(params: { readonly packageId: string | null | undefined; readonly settings: SiteSettings }): void {
  if (isUndecidedPackageAllowed(params.settings) || params.packageId) return;
  throw new ValidationError(PACKAGE_REQUIRED_MESSAGE, { field: 'packageId' });
}
