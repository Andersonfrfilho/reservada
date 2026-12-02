// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SiteSettings } from '@/api/types';
import { Field } from '@/ui/Field';

export const ADS_ID_PATTERN = /^(|AW-[0-9]{6,15})$/;
export const ADS_LABEL_PATTERN = /^(|[A-Za-z0-9_-]{6,40})$/;

export const CONVERSION_EVENTS = [
  { key: 'whatsapp_click', label: 'Rótulo de conversão: clique no WhatsApp' },
  { key: 'reservation_request_sent', label: 'Rótulo de conversão: pedido de reserva ou orçamento enviado' },
  { key: 'order_sent', label: 'Rótulo de conversão: pedido antecipado enviado' },
] as const;

type TrackingEditorProps = {
  readonly value: SiteSettings;
  readonly errors: Readonly<Record<string, string>>;
  readonly onChange: (next: SiteSettings) => void;
};

export function validateTracking(settings: SiteSettings): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!/^(|G-[A-Z0-9]{4,20})$/.test(settings.googleTagId)) errors['googleTagId'] = 'Use o formato G-XXXXXXXXXX (ID de medição do GA4).';
  if (!/^(|GTM-[A-Z0-9]{4,12})$/.test(settings.googleTagManagerId ?? '')) errors['googleTagManagerId'] = 'Use o formato GTM-XXXXXXX (ID do contêiner).';
  if (!ADS_ID_PATTERN.test(settings.googleAdsId ?? '')) errors['googleAdsId'] = 'Use o formato AW-0000000000 (ID do Google Ads).';
  for (const { key } of CONVERSION_EVENTS) {
    if (!ADS_LABEL_PATTERN.test(settings.googleAdsConversionLabels?.[key] ?? '')) errors[`label:${key}`] = 'Use de 6 a 40 letras, números, - ou _.';
  }
  return errors;
}

export function TrackingEditor({ value, errors, onChange }: TrackingEditorProps): ReactNode {
  const labels = value.googleAdsConversionLabels ?? {};
  return (
    <section className="card">
      <h2>Rastreamento</h2>
      <div className="form-grid">
        <Field label="ID do Meta Pixel" hint="Só carrega depois que o visitante aceita os cookies.">{(props) => <input {...props} value={value.metaPixelId} onChange={(event) => onChange({ ...value, metaPixelId: event.target.value.trim() })} />}</Field>
        <Field label="ID de medição do Google Analytics (GA4)" hint="Ex.: G-XXXXXXXXXX. Só carrega depois que o visitante aceita os cookies." error={errors['googleTagId']}>{(props) => <input {...props} maxLength={22} value={value.googleTagId} onChange={(event) => onChange({ ...value, googleTagId: event.target.value.trim().toUpperCase() })} />}</Field>
        <Field label="ID do Google Tag Manager" hint="Ex.: GTM-XXXXXXX. Use este ou o GA4, não os dois." error={errors['googleTagManagerId']}>{(props) => <input {...props} maxLength={16} value={value.googleTagManagerId ?? ''} onChange={(event) => onChange({ ...value, googleTagManagerId: event.target.value.trim().toUpperCase() })} />}</Field>
        <Field label="ID do Google Ads" hint="Ex.: AW-0000000000. Só carrega depois que o visitante aceita os cookies; deixe vazio para não usar." error={errors['googleAdsId']}>{(props) => <input {...props} maxLength={18} value={value.googleAdsId ?? ''} onChange={(event) => onChange({ ...value, googleAdsId: event.target.value.trim().toUpperCase() })} />}</Field>
        {CONVERSION_EVENTS.map(({ key, label }) => (
          <Field key={key} label={label} hint="Opcional. Sem rótulo, o Google Ads não recebe essa conversão." error={errors[`label:${key}`]}>
            {(props) => <input {...props} maxLength={40} value={labels[key] ?? ''} onChange={(event) => onChange({ ...value, googleAdsConversionLabels: { ...labels, [key]: event.target.value.trim() } })} />}
          </Field>
        ))}
      </div>
    </section>
  );
}
