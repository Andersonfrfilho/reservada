// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { companyProfiles, tenants } from '@/infra/database/schema';

import type { BotFlowServices, FlowActions } from './botFlow.types';
import { CONTEXT_KEY, FLOW_ACTION } from './botFlows.constant';

type CompanyAddress = Pick<typeof companyProfiles.$inferSelect, 'street' | 'streetNumber' | 'district' | 'city' | 'state'>;

export function formatAddress(address: CompanyAddress | undefined): string {
  if (!address) return '';
  const street = [address.street, address.streetNumber].filter(Boolean).join(', ');
  const city = [address.city, address.state].filter(Boolean).join(' - ');
  return [street, address.district, city].filter(Boolean).join(' · ');
}

// The place the customer is sent to: coordinates from Painel > Site (nothing when unset) and the address from Painel > Empresa.
export async function loadTenantPlace(params: { readonly services: Pick<BotFlowServices, 'database'>; readonly tenantId: string }) {
  const { database } = params.services;
  const [tenant] = await database.select({ name: tenants.name, siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, params.tenantId));
  const [profile] = await database.select().from(companyProfiles).where(eq(companyProfiles.tenantId, params.tenantId));
  const location = tenant?.siteSettings.location;
  const hasCoordinates = location?.latitude !== undefined && location.longitude !== undefined;
  return {
    name: tenant?.name ?? '',
    address: formatAddress(profile),
    latitude: hasCoordinates ? location?.latitude : undefined,
    longitude: hasCoordinates ? location?.longitude : undefined,
  };
}

export function createLocationActions(services: BotFlowServices): FlowActions {
  return {
    [FLOW_ACTION.LOAD_LOCATION]: async ({ session }) => {
      const place = await loadTenantPlace({ services, tenantId: session.companyId });
      return { context: {
        [CONTEXT_KEY.LOCATION_LATITUDE]: place.latitude ?? '', [CONTEXT_KEY.LOCATION_LONGITUDE]: place.longitude ?? '',
        [CONTEXT_KEY.LOCATION_NAME]: place.name, [CONTEXT_KEY.LOCATION_ADDRESS]: place.address,
      } };
    },
  };
}
