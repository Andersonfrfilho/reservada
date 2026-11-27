// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CustomerDetail } from '@adatechnology/customers-ui';

import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { SdkSelectSkin } from '@/ui/SdkSelectSkin';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { CustomerAvatar } from './CustomerAvatar';
import { GuestAccountCard } from './GuestAccountCard';
import { CustomerSummaryCard } from './CustomerSummaryCard';
import { customersApi } from './customersApi';
import { fetchSummary, type RecordTabName } from './customerRecordApi';
import { ConversationsTab } from './tabs/ConversationsTab';
import { DocumentsTab } from './tabs/DocumentsTab';
import { OrdersTab } from './tabs/OrdersTab';
import { ReservationsTab } from './tabs/ReservationsTab';

const TAB_PARAM = 'tab';
const DEFAULT_TAB: RecordTabName = 'reservations';
const TABS: readonly { readonly id: RecordTabName; readonly label: string; readonly permission: string }[] = [
  { id: 'reservations', label: 'Reservas', permission: 'customers:read' },
  { id: 'orders', label: 'Pedidos', permission: 'customers:read' },
  { id: 'conversations', label: 'Conversas', permission: 'conversations:manage' },
  { id: 'documents', label: 'Documentos', permission: 'conversations:manage' },
];
const VISIBLE_PHONE_DIGITS = 4;

function maskPhone(number: string): string {
  const digits = number.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length > 11 ? digits.slice(2) : digits;
  const hidden = '•'.repeat(Math.max(local.length - VISIBLE_PHONE_DIGITS - 2, 0));
  return local.length > VISIBLE_PHONE_DIGITS + 2 ? `(${local.slice(0, 2)}) ${hidden}-${local.slice(-VISIBLE_PHONE_DIGITS)}` : `•••• ${local.slice(-VISIBLE_PHONE_DIGITS)}`;
}

function TabPanel({ tab, customerId }: { readonly tab: RecordTabName; readonly customerId: string }): ReactNode {
  if (tab === 'orders') return <OrdersTab customerId={customerId} />;
  if (tab === 'conversations') return <ConversationsTab customerId={customerId} />;
  if (tab === 'documents') return <DocumentsTab customerId={customerId} />;
  return <ReservationsTab customerId={customerId} />;
}

export function CustomerRecord({ customerId }: { readonly customerId: string }): ReactNode {
  const { can } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isEditing, setIsEditing] = useState(false);
  const customer = useResource(() => customersApi.getCustomer(customerId), [customerId]);
  const summary = useResource(() => fetchSummary(customerId), [customerId]);
  const tabs = TABS.filter((tab) => can(tab.permission));
  const requested = searchParams.get(TAB_PARAM);
  const activeTab = tabs.find((tab) => tab.id === requested)?.id ?? tabs[0]?.id ?? DEFAULT_TAB;

  // Each tab owns its own filters, sort and page in the URL; leaving a tab drops them so the next one starts clean.
  function handleTabChange(next: RecordTabName): void {
    setSearchParams(next === DEFAULT_TAB ? {} : { [TAB_PARAM]: next }, { replace: true });
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const target = tabs[(index + step + tabs.length) % tabs.length];
    if (!target) return;
    handleTabChange(target.id);
    document.getElementById(`record-tab-${target.id}`)?.focus();
  }

  if (customer.error && !customer.data) return <ErrorState message={customer.error} onRetry={customer.reload} />;
  if (!customer.data || !summary.data) return summary.error ? <ErrorState message={summary.error} onRetry={summary.reload} /> : <LoadingState label="Carregando cliente…" />;
  const name = customer.data.name ?? 'Cliente sem nome';
  const phone = customer.data.phones.find((item) => item.isWhatsApp) ?? customer.data.phones[0];

  return (
    <>
      <header className="record-header">
        <CustomerAvatar name={name} isLarge />
        <div className="record-identity"><h2>{name}</h2><p className="muted">{phone ? maskPhone(phone.number) : 'Sem telefone'}</p></div>
        <div className="record-actions">
          {can('customers:write') ? <button type="button" className="btn btn-secondary" onClick={() => setIsEditing(true)}><Icon name="edit" />Editar cadastro</button> : null}
          <Link className="btn btn-secondary" to="/clientes">Voltar à lista</Link>
        </div>
      </header>
      <div className="record-layout">
        <CustomerSummaryCard key={`${summary.data.tags.join('|')}-${summary.data.notes}`} customerId={customerId} summary={summary.data} canWrite={can('customers:write')} onSaved={summary.reload} />
        <section className="record-main" aria-label="Histórico do cliente">
          {can('customers:read') ? <GuestAccountCard customerId={customerId} canWrite={can('customers:write')} /> : null}
          <div role="tablist" aria-label="Histórico" className="record-tabs">
            {tabs.map((tab, index) => (
              <button key={tab.id} id={`record-tab-${tab.id}`} type="button" role="tab" aria-selected={tab.id === activeTab} aria-controls="record-panel" tabIndex={tab.id === activeTab ? 0 : -1}
                className="record-tab" onClick={() => handleTabChange(tab.id)} onKeyDown={(event) => handleTabKeyDown(event, index)}>{tab.label}</button>
            ))}
          </div>
          <div id="record-panel" role="tabpanel" aria-labelledby={`record-tab-${activeTab}`} className="record-panel"><TabPanel key={activeTab} tab={activeTab} customerId={customerId} /></div>
        </section>
      </div>
      {isEditing ? (
        <Modal title="Editar cadastro" isWide onClose={() => setIsEditing(false)}>
          <div className="sdk-panel"><SdkSelectSkin><CustomerDetail customerId={customerId} onSaved={() => { toast.success('Cliente salvo.'); customer.reload(); summary.reload(); setIsEditing(false); }} /></SdkSelectSkin></div>
        </Modal>
      ) : null}
    </>
  );
}
