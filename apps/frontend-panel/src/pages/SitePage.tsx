// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from 'react';

import { getSiteSettings, saveSiteSettings } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { SiteSettings, SocialLinks } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { TranslationsField } from '@/translations/TranslationsField';
import { Field, Toggle } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/settings.css';

import { AboutEditor } from './site/AboutEditor';
import { AmbientAudioEditor } from './site/AmbientAudioEditor';
import { AnnouncementEditor } from './site/AnnouncementEditor';
import { RestaurantEditor } from './site/RestaurantEditor';
import { MenuNoticeEditor } from './site/MenuNoticeEditor';
import { TableSlotsEditor } from './site/TableSlotsEditor';
import { EventSpaceEditor } from './site/EventSpaceEditor';
import { StayEditor } from './site/StayEditor';
import { ValuesEditor } from './site/ValuesEditor';
import { PaymentMethodsEditor } from './site/PaymentMethodsEditor';
import { SectionTitlesEditor } from './site/SectionTitlesEditor';
import { HeroHighlightsEditor } from './site/HeroHighlightsEditor';
import { PhotosEditor } from './site/PhotosEditor';
import { SocialLinksEditor } from './site/social/SocialLinksEditor';
import { validateSocialLinks } from './site/social/socialNetworks';
import { EmbedSnippet } from './site/EmbedSnippet';
import { usePreviewSplit } from './site/preview/usePreviewSplit';
import { SitePreview } from './site/SitePreview';
import { buildPreviewPayload } from './site/buildPreviewOverrides';
import { LegalPagesEditor } from './site/LegalPagesEditor';
import { LocationEditor, toLocationDraft, toLocationInput, validateLocationDraft, type LocationDraft } from './site/LocationEditor';

// A scroll right after a focus is the browser bringing the field into view, not the owner moving to another section.
const FOCUS_SCROLL_GRACE_MS = 600;

// Sections of the form, by how much of each is on screen; fields inside a section only count through the section itself.
function mostVisibleField(): string | undefined {
  let best: { field: string | undefined; visible: number } = { field: undefined, visible: 0 };
  for (const element of document.querySelectorAll<HTMLElement>('.site-column > [data-preview-field], .site-column [data-preview-field].is-preview-area')) {
    const box = element.getBoundingClientRect();
    const visible = Math.max(0, Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0));
    if (visible > best.visible) best = { field: element.dataset.previewField, visible };
  }
  return best.field;
}

function isValidUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function validate(settings: SiteSettings): Record<string, string> {
  const errors: Record<string, string> = {};
  Object.assign(errors, validateSocialLinks(settings.socialLinks));
  if (!/^(|G-[A-Z0-9]{4,20})$/.test(settings.googleTagId)) errors['googleTagId'] = 'Use o formato G-XXXXXXXXXX (ID de medição do GA4).';
  if (!/^(|GTM-[A-Z0-9]{4,12})$/.test(settings.googleTagManagerId ?? '')) errors['googleTagManagerId'] = 'Use o formato GTM-XXXXXXX (ID do contêiner).';
  const { announcement } = settings;
  if (announcement.isEnabled && !announcement.title.trim()) errors.title = 'Informe o título do aviso.';
  if (announcement.buttonUrl && !isValidUrl(announcement.buttonUrl)) errors.buttonUrl = 'Informe um endereço completo, começando com https://';
  if (announcement.startsOn && announcement.endsOn && announcement.endsOn < announcement.startsOn) errors.endsOn = 'O fim não pode ser antes do início.';
  if (settings.about?.isEnabled && (!settings.about.title.trim() || !settings.about.body.trim())) errors.about = 'Para mostrar a página, informe o título e o texto.';
  if (settings.tableBooking?.slots.some((period) => !period.label.trim() || period.times.length === 0)) errors['tableBooking'] = 'Cada período precisa de nome e de ao menos um horário.';
  if (settings.menuNotice?.isEnabled && (!settings.menuNotice.title.trim() || !settings.menuNotice.message.trim())) errors['menuNotice'] = 'Para mostrar o aviso, informe o título e o texto.';
  return errors;
}

export function SitePage(): ReactNode {
  const { staff } = useAuth();
  const toast = useToast();
  const resource = useResource(getSiteSettings, []);
  const [settings, setSettings] = useState<SiteSettings | undefined>(undefined);
  const [locationDraft, setLocationDraft] = useState<LocationDraft>(toLocationDraft(undefined));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  // The section the preview follows: the last field focused, or the section most visible while the owner scrolls the form. It never clears on blur,
  // so opening a dialog (photo editor) or clicking Save leaves the preview where it is.
  const [previewField, setPreviewField] = useState<string | undefined>(undefined);
  const [photosVersion, setPhotosVersion] = useState(0);
  const lastFocusAtRef = useRef(0);
  const split = usePreviewSplit();
  const previewPayload = useMemo(() => (settings ? buildPreviewPayload(settings, locationDraft) : {}), [settings, locationDraft]);

  function handleFocusCapture(event: FocusEvent<HTMLElement>): void {
    const field = (event.target as HTMLElement).closest<HTMLElement>('[data-preview-field]')?.dataset.previewField;
    if (field === undefined) return;
    lastFocusAtRef.current = Date.now();
    setPreviewField(field);
  }

  useEffect(() => {
    if (!settings) return undefined;
    let frame = 0;
    function followScroll(): void {
      frame = 0;
      if (Date.now() - lastFocusAtRef.current < FOCUS_SCROLL_GRACE_MS) return;
      const best = mostVisibleField();
      if (best !== undefined) setPreviewField(best);
    }
    function handleScroll(): void {
      if (frame === 0) frame = window.requestAnimationFrame(followScroll);
    }
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [Boolean(settings)]);

  useEffect(() => {
    setSettings(resource.data);
    setLocationDraft(toLocationDraft(resource.data?.location));
  }, [resource.data]);

  async function handleSave(): Promise<void> {
    if (!settings) return;
    const found = { ...validate(settings), ...validateLocationDraft(locationDraft) };
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error('Corrija os campos destacados.');
      return;
    }
    setIsSaving(true);
    try {
      const links = Object.fromEntries(Object.entries(settings.socialLinks).filter(([, value]) => value)) as SocialLinks;
      const values = (settings.values ?? []).filter((entry) => entry.title.trim() !== '' || entry.text.trim() !== '');
      const heroHighlights = (settings.heroHighlights ?? []).filter((entry) => entry.label.trim() !== '');
      resource.setData(await saveSiteSettings({ ...settings, values, heroHighlights, socialLinks: links, location: toLocationInput(locationDraft) }));
      toast.success('Configurações do site salvas.');
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Site" subtitle="Redes sociais, localização, rastreamento e o aviso do site." />
      {resource.isLoading && !settings ? <LoadingState /> : null}
      {resource.error && !settings ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {settings ? (
        <>
          <div className={split.isSplit ? 'site-grid is-split' : 'site-grid'} style={split.isSplit ? ({ '--split-percent': split.ratio } as CSSProperties) : undefined}>
            <div className="site-column" onFocusCapture={handleFocusCapture}>
              <section className="card">
                <h2>Apresentação</h2>
                <div className="form-grid">
                  <div className="is-wide"><Field label="Frase de apresentação" hint="Aparece no topo do site.">{(props) => <input {...props} data-preview-field="tagline" maxLength={160} value={settings.tagline ?? ''} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} />}</Field></div>
                  <TranslationsField entityType="site" entityKey="site" path="tagline" label="Frase de apresentação" />
                  <Field label="Cidade">{(props) => <input {...props} data-preview-field="place" maxLength={80} value={settings.cityLabel ?? ''} onChange={(event) => setSettings({ ...settings, cityLabel: event.target.value })} />}</Field>
                  <Field label="Região">{(props) => <input {...props} data-preview-field="place" maxLength={80} value={settings.regionLabel ?? ''} onChange={(event) => setSettings({ ...settings, regionLabel: event.target.value })} />}</Field>
                </div>
              </section>
              <HeroHighlightsEditor value={settings.heroHighlights} onChange={(heroHighlights) => setSettings({ ...settings, heroHighlights })} />
              <RestaurantEditor value={settings.restaurant} onChange={(restaurant) => setSettings({ ...settings, restaurant })} />
              <StayEditor stay={settings.stay} eventSpace={settings.eventSpace} lodging={settings.lodging} onChange={(next) => setSettings({ ...settings, ...next })} />
              <EventSpaceEditor value={settings.eventSpace} onChange={(eventSpace) => setSettings({ ...settings, eventSpace })} />
              <section className="card">
                <h2>Som ambiente</h2>
                <p className="muted">Sons suaves de natureza (gerados no navegador ou o áudio da própria empresa). Começa desligado: só toca quando o visitante aperta o botão do site.</p>
                <Toggle label="Oferecer som ambiente" isChecked={settings.ambientSound?.isEnabled ?? false} onChange={(isEnabled) => setSettings({ ...settings, ambientSound: { ...settings.ambientSound, isEnabled } })} />
                <Toggle label="Animar a página com o som" isChecked={settings.ambientSound?.isAnimated ?? true} isDisabled={!(settings.ambientSound?.isEnabled ?? false)} onChange={(isAnimated) => setSettings({ ...settings, ambientSound: { ...settings.ambientSound, isEnabled: settings.ambientSound?.isEnabled ?? false, isAnimated } })} />
                <Toggle label="Passarinhos passando" isChecked={settings.ambientSound?.isBirdsEnabled ?? true} isDisabled={!(settings.ambientSound?.isEnabled ?? false)} onChange={(isBirdsEnabled) => setSettings({ ...settings, ambientSound: { ...settings.ambientSound, isEnabled: settings.ambientSound?.isEnabled ?? false, isBirdsEnabled } })} />
                <Toggle label="Começar a tocar baixinho quando o visitante interagir com a página" isChecked={settings.ambientSound?.startsAutomatically ?? false} isDisabled={!(settings.ambientSound?.isEnabled ?? false)} onChange={(startsAutomatically) => setSettings({ ...settings, ambientSound: { ...settings.ambientSound, isEnabled: settings.ambientSound?.isEnabled ?? false, startsAutomatically } })} />
                <p className="muted">O navegador só libera som depois de um toque ou tecla do visitante: o som começa baixo no primeiro gesto, nunca antes. Quem pausar não é incomodado de novo, e o cardápio não toca sozinho.</p>
                <AmbientAudioEditor />
                <p className="muted">Enquanto o som toca, um vento leve leva sementinhas da esquerda para a direita, com rajadas no ritmo do som e, de vez em quando, passarinhos atravessam a tela (paletas claras), ou vagalumes piscam (escuras). Não aparece para quem prefere menos movimento.</p>
              </section>
              <TableSlotsEditor value={settings.tableBooking} error={errors['tableBooking']} onChange={(tableBooking) => setSettings({ ...settings, tableBooking })} />
              <MenuNoticeEditor value={settings.menuNotice} error={errors['menuNotice']} onChange={(menuNotice) => setSettings({ ...settings, menuNotice })} />
              <ValuesEditor value={settings.values} onChange={(values) => setSettings({ ...settings, values })} />
              <AboutEditor value={settings.about} error={errors['about']} onChange={(about) => setSettings({ ...settings, about })} />
              <SectionTitlesEditor news={settings.news} gallery={settings.gallery} onChange={(next) => setSettings({ ...settings, ...next })} />
              <PaymentMethodsEditor value={settings.paymentMethods} onChange={(paymentMethods) => setSettings({ ...settings, paymentMethods })} />
              <PhotosEditor onChange={() => setPhotosVersion((version) => version + 1)} />
              <SocialLinksEditor value={settings.socialLinks} errors={errors} onChange={(socialLinks) => setSettings({ ...settings, socialLinks })} />
              <section className="card">
                <h2>Rastreamento</h2>
                <div className="form-grid">
                  <Field label="ID do Meta Pixel" hint="Só carrega depois que o visitante aceita os cookies.">{(props) => <input {...props} value={settings.metaPixelId} onChange={(event) => setSettings({ ...settings, metaPixelId: event.target.value.trim() })} />}</Field>
                  <Field label="ID de medição do Google Analytics (GA4)" hint="Ex.: G-XXXXXXXXXX. Só carrega depois que o visitante aceita os cookies." error={errors['googleTagId']}>{(props) => <input {...props} maxLength={22} value={settings.googleTagId} onChange={(event) => setSettings({ ...settings, googleTagId: event.target.value.trim().toUpperCase() })} />}</Field>
                  <Field label="ID do Google Tag Manager" hint="Ex.: GTM-XXXXXXX. Use este ou o GA4, não os dois." error={errors['googleTagManagerId']}>{(props) => <input {...props} maxLength={16} value={settings.googleTagManagerId ?? ''} onChange={(event) => setSettings({ ...settings, googleTagManagerId: event.target.value.trim().toUpperCase() })} />}</Field>
                </div>
              </section>
              <LocationEditor value={locationDraft} errors={errors} onChange={setLocationDraft} />
              <AnnouncementEditor value={settings.announcement} errors={errors} onChange={(announcement) => setSettings({ ...settings, announcement })} />
              <LegalPagesEditor />
              {staff ? <EmbedSnippet tenantSlug={staff.tenant.slug} announcement={settings.announcement} /> : null}
            </div>
            <SitePreview payload={previewPayload} focus={previewField} refreshKey={photosVersion} split={split} />
          </div>
          <div className="sticky-save"><button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar configurações'}</button></div>
        </>
      ) : null}
    </>
  );
}
