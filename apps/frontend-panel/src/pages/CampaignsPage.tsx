// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { CampaignsWorkspace, CouponsProvider, type RenderSelect } from '@adatechnology/coupons-ui';
import '@adatechnology/coupons-ui/styles.css';

import { couponsAdminApi } from '@/coupons/couponsAdminApi';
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
  return (
    <>
      <PageHeader title="Campanhas" subtitle="Cupons de desconto do site e da reserva: o código, a validade, quem pediu e quanto foi usado." />
      <CouponsProvider adminApi={couponsAdminApi} timeZone={BUSINESS_TIME_ZONE} renderSelect={renderSelect} renderDateTimeInput={(props) => <DateTimeInput {...props} />}>
        <div className="sdk-panel reservada-coupons"><CampaignsWorkspace /></div>
      </CouponsProvider>
    </>
  );
}
