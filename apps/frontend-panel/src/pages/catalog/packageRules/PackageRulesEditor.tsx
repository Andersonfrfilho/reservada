// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { BookableUnit, RulesPackage } from '@/api/packageRulesApi';
import { Icon } from '@/ui/Icon';

import { BookingSection } from './BookingSection';
import { ContentSection } from './ContentSection';
import { withCommonChoice } from './commonPhotoChoice';
import { GallerySection } from './GallerySection';
import { PricingSection } from './PricingSection';
import { UnitsSection } from './UnitsSection';
import { summarizeRules } from './rulesSummary';
import { usePackageRulesForm } from './usePackageRulesForm';

type PackageRulesEditorProps = {
  readonly item: RulesPackage;
  readonly packages: readonly RulesPackage[];
  readonly units: readonly BookableUnit[];
  readonly onSaved: () => void;
};

export function PackageRulesEditor({ item, packages, units, onSaved }: PackageRulesEditorProps): ReactNode {
  const form = usePackageRulesForm({ item, onSaved });
  const { draft, setDraft } = form;
  const { details } = draft;
  return (
    <div className="rules-editor">
      <header className="card rules-head">
        <div>
          <span className="rules-eyebrow">{item.category === 'lodging' ? 'Hospedagem' : 'Evento'}</span>
          <h2>{item.name}</h2>
        </div>
        <p className="rules-summary" role="status"><Icon name="calendar" />{summarizeRules({ item, draft, units, packages })}</p>
      </header>
      <BookingSection category={item.category} rules={details.booking} onChange={(booking) => setDraft({ ...draft, details: { ...details, booking } })} />
      <PricingSection item={item} pricing={details.pricing} onChange={(pricing) => setDraft({ ...draft, details: { ...details, pricing } })} />
      <UnitsSection item={item} packages={packages} units={units} resourceIds={draft.resourceIds} holdsCheckoutDay={draft.holdsCheckoutDay}
        onChange={(change) => setDraft({ ...draft, ...change })} />
      <ContentSection content={details.content} onChange={(content) => setDraft({ ...draft, details: { ...details, content } })} />
      <GallerySection packageName={item.name} gallery={details.content.gallery} onChange={(gallery) => setDraft({ ...draft, details: { ...details, content: { ...details.content, gallery } } })}
        common={{ includes: details.content.includesCommonPhotos, ids: details.content.commonPhotoIds }}
        onCommonChange={(choice) => setDraft({ ...draft, details: { ...details, content: withCommonChoice(details.content, choice) } })} />
      <div className="rules-actions">
        <button type="button" className="btn btn-secondary" disabled={!form.isDirty || form.isSaving} onClick={form.reset}>Desfazer</button>
        <button type="button" className="btn btn-primary" aria-busy={form.isSaving} disabled={!form.isDirty || form.isSaving} onClick={() => void form.save()}><Icon name="check" />{form.isSaving ? 'Salvando…' : 'Salvar regras'}</button>
      </div>
    </div>
  );
}
