// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { CampaignsWorkspace, CouponsProvider, type RenderSelect } from '@adatechnology/coupons-ui';
import '@adatechnology/coupons-ui/styles.css';

import { useAuth } from '@/auth/AuthContext';
import { couponsAdminApi, couponsReadOnlyApi } from '@/coupons/couponsAdminApi';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { DateTimeInput } from '@/ui/DateTimeInput';
import { PageHeader } from '@/ui/PageHeader';
import { SelectMenu } from '@/ui/SelectMenu';

import '@/styles/coupons.css';

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';

// The panel's select menu (label + listbox) in place of the SDK's own list.
const renderSelect: RenderSelect = (props) => (
  <div className="field"><label htmlFor={props.id}>{props.label}</label><SelectMenu {...props} /></div>
);

// Campaigns, codes, contacts, uses and report of the coupon module (`@adatechnology/coupons-ui`), on the panel palette.
export function CampaignsPage(): ReactNode {
  const { can } = useAuth();
  const isReadOnly = !can('settings:manage');
  const subtitle = isReadOnly ? 'Quem pediu o cupom em cada campanha (só consulta).' : 'Cupons de desconto do site e da reserva: o código, a validade, quem pediu e quanto foi usado.';
  return (
    <>
      <PageHeader title="Campanhas" subtitle={subtitle} />
      <CouponsProvider
        adminApi={isReadOnly ? couponsReadOnlyApi : couponsAdminApi} timeZone={BUSINESS_TIME_ZONE} renderSelect={renderSelect}
        renderDateTimeInput={(props) => <DateTimeInput {...props} />}
        renderDateRangeInput={(props) => <PeriodFilter id={props.id} label={props.label} period={props.value} onChange={props.onChange} />}
      >
        <div className="sdk-panel reservada-coupons"><CampaignsWorkspace readOnly={isReadOnly} /></div>
      </CouponsProvider>
    </>
  );
}
