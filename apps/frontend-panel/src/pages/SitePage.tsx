// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FocusEvent, type ReactNode } from 'react';

import { getSiteSettings, saveSiteSettings } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import type { SiteSettings, SocialLinks } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { useResource } from '@/hooks/useResource';
import { Field } from '@/ui/Field';
import { PageHeader } from '@/ui/PageHeader';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/settings.css';

import { AnnouncementEditor } from './site/AnnouncementEditor';
import { BrandEditor } from './site/BrandEditor';
import { RestaurantEditor } from './site/RestaurantEditor';
import { StayEditor } from './site/StayEditor';
import { ValuesEditor } from './site/ValuesEditor';
import { HeroHighlightsEditor } from './site/HeroHighlightsEditor';
import { PhotosEditor } from './site/PhotosEditor';
import { EmbedSnippet } from './site/EmbedSnippet';
import { SitePreview } from './site/SitePreview';
import { LocationEditor, toLocationDraft, toLocationInput, validateLocationDraft, type LocationDraft } from './site/LocationEditor';

const SOCIAL_FIELDS: { key: keyof SocialLinks; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/…' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/…' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@…' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@…' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: 'https://wa.me/55…' },
];

function isValidUrl(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function validate(settings: SiteSettings): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of SOCIAL_FIELDS) {
    const value = settings.socialLinks[field.key];
    if (field.key !== 'whatsapp' && value && !isValidUrl(value)) errors[field.key] = 'Informe um endereço completo, começando com https://';
  }
  const { announcement } = settings;
  if (announcement.isEnabled && !announcement.title.trim()) errors.title = 'Informe o título do aviso.';
  if (announcement.buttonUrl && !isValidUrl(announcement.buttonUrl)) errors.buttonUrl = 'Informe um endereço completo, começando com https://';
  if (announcement.startsOn && announcement.endsOn && announcement.endsOn < announcement.startsOn) errors.endsOn = 'O fim não pode ser antes do início.';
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
  const [focusField, setFocusField] = useState<string | undefined>(undefined);
  const [scrollField, setScrollField] = useState<string | undefined>(undefined);

  function handleBlurCapture(event: FocusEvent<HTMLElement>): void {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusField(undefined);
  }

  function handleFocusCapture(event: FocusEvent<HTMLElement>): void {
    const field = (event.target as HTMLElement).closest<HTMLElement>('[data-preview-field]')?.dataset.previewField;
    setFocusField(field);
  }

  useEffect(() => {
    if (!settings) return undefined;
    const ratios = new Map<Element, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) ratios.set(entry.target, entry.isIntersecting ? entry.intersectionRatio : 0);
      let best: { field: string | undefined; ratio: number } = { field: undefined, ratio: 0 };
      for (const [element, ratio] of ratios) if (ratio > best.ratio) best = { field: (element as HTMLElement).dataset.previewField, ratio };
      if (best.field !== undefined) setScrollField(best.field);
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    for (const section of document.querySelectorAll('.site-column > [data-preview-field]')) observer.observe(section);
    return () => observer.disconnect();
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
          <div className="site-grid">
            <div className="site-column" onFocusCapture={handleFocusCapture} onBlurCapture={handleBlurCapture}>
              <section className="card">
                <h2>Apresentação</h2>
                <div className="form-grid">
                  <div className="is-wide"><Field label="Frase de apresentação" hint="Aparece no topo do site.">{(props) => <input {...props} data-preview-field="tagline" maxLength={160} value={settings.tagline ?? ''} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} />}</Field></div>
                  <Field label="Cidade">{(props) => <input {...props} data-preview-field="place" maxLength={80} value={settings.cityLabel ?? ''} onChange={(event) => setSettings({ ...settings, cityLabel: event.target.value })} />}</Field>
                  <Field label="Região">{(props) => <input {...props} data-preview-field="place" maxLength={80} value={settings.regionLabel ?? ''} onChange={(event) => setSettings({ ...settings, regionLabel: event.target.value })} />}</Field>
                </div>
              </section>
              <HeroHighlightsEditor value={settings.heroHighlights} onChange={(heroHighlights) => setSettings({ ...settings, heroHighlights })} />
              <RestaurantEditor value={settings.restaurant} onChange={(restaurant) => setSettings({ ...settings, restaurant })} />
              <StayEditor stay={settings.stay} eventSpace={settings.eventSpace} onChange={(next) => setSettings({ ...settings, ...next })} />
              <ValuesEditor value={settings.values} onChange={(values) => setSettings({ ...settings, values })} />
              <BrandEditor />
              <PhotosEditor />
              <section className="card" data-preview-field="socialLinks">
                <h2>Redes sociais</h2>
                <div className="form-grid">
                  {SOCIAL_FIELDS.map((field) => (
                    <Field key={field.key} label={field.label} error={errors[field.key]}>
                      {(props) => <input {...props} type="url" placeholder={field.placeholder} value={settings.socialLinks[field.key] ?? ''} onChange={(event) => setSettings({ ...settings, socialLinks: { ...settings.socialLinks, [field.key]: event.target.value.trim() } })} />}
                    </Field>
                  ))}
                </div>
              </section>
              <section className="card">
                <h2>Rastreamento</h2>
                <div className="form-grid">
                  <Field label="ID do Meta Pixel" hint="Só carrega depois que o visitante aceita os cookies.">{(props) => <input {...props} value={settings.metaPixelId} onChange={(event) => setSettings({ ...settings, metaPixelId: event.target.value.trim() })} />}</Field>
                  <Field label="ID do Google Tag" hint="Ex.: G-XXXXXXXXXX">{(props) => <input {...props} value={settings.googleTagId} onChange={(event) => setSettings({ ...settings, googleTagId: event.target.value.trim() })} />}</Field>
                </div>
              </section>
              <LocationEditor value={locationDraft} errors={errors} onChange={setLocationDraft} />
              <AnnouncementEditor value={settings.announcement} errors={errors} onChange={(announcement) => setSettings({ ...settings, announcement })} />
              {staff ? <EmbedSnippet tenantSlug={staff.tenant.slug} /> : null}
            </div>
            <SitePreview settings={settings} locationDraft={locationDraft} focus={focusField ?? scrollField} />
          </div>
          <div className="sticky-save"><button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar configurações'}</button></div>
        </>
      ) : null}
    </>
  );
}
