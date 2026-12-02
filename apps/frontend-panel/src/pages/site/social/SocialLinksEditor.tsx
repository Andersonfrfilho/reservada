// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SocialLinks } from '@/api/types';
import { BrandIcon } from '@/ui/BrandIcon';
import { Field } from '@/ui/Field';

import { completeSocialUrl, editWhatsApp, SOCIAL_FIELDS, whatsAppFromStored, whatsAppToStored, type UrlNetwork } from './socialNetworks';

import './socialLinks.css';

type SocialLinksEditorProps = {
  readonly value: SocialLinks;
  readonly errors: Readonly<Record<string, string>>;
  readonly onChange: (next: SocialLinks) => void;
};

export function SocialLinksEditor({ value, errors, onChange }: SocialLinksEditorProps): ReactNode {
  return (
    <section className="card" data-preview-field="socialLinks">
      <h2>Redes sociais</h2>
      <p className="hint">Os perfis aparecem juntos no rodapé do site. Cole o link ou só o @usuário; o WhatsApp vira o link da conversa.</p>
      <div className="form-grid">
        {SOCIAL_FIELDS.map((field) => {
          const isPhone = field.key === 'whatsapp';
          const shown = isPhone ? whatsAppFromStored(value.whatsapp) : value[field.key] ?? '';
          return (
            <Field key={field.key} label={field.label} error={errors[field.key]}>
              {(props) => (
                <div className="social-input">
                  <BrandIcon brand={field.key} />
                  <input {...props} type={isPhone ? 'tel' : 'text'} inputMode={isPhone ? 'tel' : 'url'} autoComplete="off" maxLength={isPhone ? 19 : 300}
                    placeholder={field.placeholder} value={shown}
                    onChange={(event) => onChange({ ...value, [field.key]: isPhone ? whatsAppToStored(editWhatsApp({ previous: shown, next: event.target.value })) : event.target.value.trim() })}
                    onBlur={isPhone ? undefined : () => onChange({ ...value, [field.key]: completeSocialUrl({ network: field.key as UrlNetwork, value: shown }) })} />
                </div>
              )}
            </Field>
          );
        })}
      </div>
    </section>
  );
}
