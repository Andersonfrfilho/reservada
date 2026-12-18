// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { getCompany, type CompanyTheme, type ReservationRules, type ThemePreset } from '@/api/companyApi';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { Icon } from '@/ui/Icon';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/bot.css';
import '@/styles/company.css';
import '@/styles/settings.css';

import { BookingRulesSection } from './company/BookingRulesSection';
import { BrandSection } from './company/BrandSection';
import { BusinessHoursSection } from './company/BusinessHoursSection';
import { CertificateSection } from './company/CertificateSection';
import { FiscalSection } from './company/FiscalSection';
import { ContactSection } from './company/ContactSection';
import { ChannelConnectionSection } from './company/ChannelConnectionSection';
import { PaymentConnectionSection } from './company/PaymentConnectionSection';
import { StripeConnectionSection } from './company/StripeConnectionSection';
import { IdentificationSection } from './company/IdentificationSection';
import { ReservationRulesSection } from './company/ReservationRulesSection';
import { BirthdaySuggestionsSection } from './company/BirthdaySuggestionsSection';
import { GuestActivationSection } from './company/GuestActivationSection';
import { GuestGoogleCalendarSection } from './company/GuestGoogleCalendarSection';
import { GuestSwitchesSection } from './company/GuestSwitchesSection';
import { PhoneVerificationSection } from './company/PhoneVerificationSection';
import { ReviewLinkSection } from './company/ReviewLinkSection';
import { useCompanyProfileForm } from './company/useCompanyProfileForm';

type TabId = 'identificacao' | 'contato' | 'marca' | 'horario' | 'reservas' | 'pagamento' | 'portais' | 'certificado' | 'fiscal';
type CompanyTab = { readonly id: TabId; readonly label: string; readonly isOwnerOnly: boolean };

// The hours tab is open to managers too (the hours API allows them); everything else is the owner's, and the API says so per route.
const TABS: readonly CompanyTab[] = [
  { id: 'identificacao', label: 'Identificação', isOwnerOnly: true },
  { id: 'contato', label: 'Contato e endereço', isOwnerOnly: true },
  { id: 'marca', label: 'Marca', isOwnerOnly: true },
  { id: 'horario', label: 'Horário', isOwnerOnly: false },
  { id: 'reservas', label: 'Reservas', isOwnerOnly: true },
  { id: 'pagamento', label: 'Pagamento', isOwnerOnly: true },
  { id: 'portais', label: 'Portais', isOwnerOnly: true },
  { id: 'certificado', label: 'Certificado', isOwnerOnly: true },
  { id: 'fiscal', label: 'Fiscal', isOwnerOnly: true },
];

export function CompanyPage(): ReactNode {
  const { can } = useAuth();
  const isOwner = can('company:manage');
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const resource = useResource(async () => (isOwner ? getCompany() : undefined), [isOwner]);
  const form = useCompanyProfileForm(resource.data);
  const tabs = TABS.filter((tab) => isOwner || !tab.isOwnerOnly);
  const activeId = tabs.find((tab) => `#${tab.id}` === location.hash)?.id ?? tabs[0]?.id;
  const isProfileTab = activeId === 'identificacao' || activeId === 'contato';

  useEffect(() => { document.getElementById(`tab-${activeId}`)?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [activeId]);

  useEffect(() => {
    if (!isProfileTab || !form.isDirty) return undefined;
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isProfileTab, form.isDirty]);

  function handleThemeSaved(theme: CompanyTheme): void {
    if (resource.data) resource.setData({ ...resource.data, theme });
  }

  function handlePresetsChanged(themePresets: readonly ThemePreset[]): void {
    if (resource.data) resource.setData({ ...resource.data, themePresets });
  }

  function handleRulesSaved(reservationRules: ReservationRules): void {
    if (resource.data) resource.setData({ ...resource.data, reservationRules });
  }

  function handleReviewLinkSaved(reviewUrl: string): void {
    if (resource.data) resource.setData({ ...resource.data, reviewUrl });
  }

  async function handleSave(): Promise<void> {
    const result = await form.save();
    if (result.isOk) toast.success(result.message);
    else toast.error(result.message);
  }

  const isWaiting = isOwner && !resource.data;
  return (
    <>
      <PageHeader title="Empresa" subtitle="Quem é a empresa, como ela aparece e quando atende." />
      <div className="tabs" role="tablist" aria-label="Seções da empresa">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" id={`tab-${tab.id}`} aria-selected={activeId === tab.id} aria-controls={`panel-${tab.id}`} className="tab"
            onClick={() => navigate({ hash: tab.id }, { replace: true })}>{tab.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${activeId}`} aria-labelledby={`tab-${activeId}`} className="company-panel">
        {isWaiting && resource.isLoading ? <LoadingState /> : null}
        {isWaiting && resource.error ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
        {resource.data && activeId === 'identificacao' ? <IdentificationSection form={form} /> : null}
        {resource.data && activeId === 'contato' ? <ContactSection form={form} /> : null}
        {resource.data && activeId === 'marca' ? <BrandSection company={resource.data} onThemeSaved={handleThemeSaved} onPresetsChanged={handlePresetsChanged} /> : null}
        {activeId === 'horario' ? <BusinessHoursSection /> : null}
        {resource.data && activeId === 'reservas' ? <ReservationRulesSection rules={resource.data.reservationRules} onSaved={handleRulesSaved} /> : null}
        {resource.data && activeId === 'reservas' ? <ReviewLinkSection reviewUrl={resource.data.reviewUrl} onSaved={handleReviewLinkSaved} /> : null}
        {isOwner && activeId === 'reservas' ? <GuestSwitchesSection /> : null}
        {isOwner && activeId === 'reservas' ? <GuestActivationSection /> : null}
        {isOwner && activeId === 'reservas' ? <GuestGoogleCalendarSection /> : null}
        {isOwner && activeId === 'reservas' ? <PhoneVerificationSection /> : null}
        {isOwner && activeId === 'reservas' ? <BirthdaySuggestionsSection /> : null}
        {isOwner && activeId === 'pagamento' ? <BookingRulesSection /> : null}
        {isOwner && activeId === 'pagamento' ? <StripeConnectionSection /> : null}
        {isOwner && activeId === 'pagamento' ? <PaymentConnectionSection /> : null}
        {isOwner && activeId === 'portais' ? <ChannelConnectionSection /> : null}
        {isOwner && activeId === 'certificado' ? <CertificateSection /> : null}
        {isOwner && activeId === 'fiscal' ? <FiscalSection /> : null}
      </div>
      {resource.data && isProfileTab ? (
        <div className="sticky-save">
          <button type="button" className="btn btn-primary" aria-busy={form.isSaving} disabled={form.isSaving || !form.isDirty} onClick={() => void handleSave()}>
            <Icon name="check" />{form.isSaving ? 'Salvando…' : 'Salvar dados da empresa'}
          </button>
        </div>
      ) : null}
    </>
  );
}
