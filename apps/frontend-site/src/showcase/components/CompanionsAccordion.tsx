// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { formatCompanionDocumentInput, normalizePersonName } from '../../lib/brazilianDocuments';
import { isDraftEmpty, type CompanionDraft, type CompanionDraftErrors } from '../../lib/companionDrafts';
import { ageLabel } from '../../lib/party';
import type { CompanionHistoryEntry } from '../../../../api/src/shared/booking/companionHistory';
import { BirthDateInput } from './BirthDateInput';
import { CompanionHistoryChips } from './CompanionHistoryChips';
import { GenderPicker } from './GenderPicker';
import { PartyIcon } from './PartyIcon';
import { maskPhone } from '../../lib/phoneMask';
import { BABY_MAXIMUM_AGE } from '../../lib/party';
import { Icon } from './Icon';
import { PortalField } from './PortalField';

// A group of thirty would be thirty sections: the first ones show, the rest open on request (or when one has a problem).
const VISIBLE_LIMIT = 12;

type CompanionsAccordionProps = {
  readonly idPrefix: string;
  readonly drafts: readonly CompanionDraft[];
  readonly errors: Readonly<Record<number, CompanionDraftErrors>>;
  readonly isCompany: boolean;
  // Months of each child under 1 year (party order), for the baby titles.
  readonly months?: readonly string[];
  readonly onChange: (drafts: readonly CompanionDraft[]) => void;
  // Given, the logged guest sees quick-fill chips with the people of earlier reservations.
  readonly onPickHistory?: (entry: CompanionHistoryEntry) => void;
};

type PersonKind = 'adult' | 'child' | 'baby';

function kindOf(draft: CompanionDraft): PersonKind {
  if (draft.ageGroup === 'adult') return 'adult';
  return draft.childAge.trim() !== '' && Number(draft.childAge) <= BABY_MAXIMUM_AGE ? 'baby' : 'child';
}

// "Acompanhante 1 — Adulto", "Criança 1 — 6 anos", "Bebê 1 — 8 meses" (babies and children are numbered apart).
function titleOf(params: { readonly draft: CompanionDraft; readonly drafts: readonly CompanionDraft[]; readonly months: readonly string[] }): string {
  const { draft } = params;
  const kind = kindOf(draft);
  if (kind === 'adult') return t('booking.companions.titleAdult', { number: draft.slot + 1 });
  const ordinal = params.drafts.filter((other) => other.ageGroup === 'child' && other.slot <= draft.slot && kindOf(other) === kind).length;
  return t(kind === 'baby' ? 'booking.companions.titleBaby' : 'booking.companions.titleChild', { number: ordinal, age: ageLabel(draft.childAge, params.months[draft.slot] ?? '', t) });
}

// One collapsible section per person besides the booker, created from the counts; all optional unless the booking is for a company.
export function CompanionsAccordion({ idPrefix, drafts, errors, isCompany, months, onChange, onPickHistory }: CompanionsAccordionProps): ReactNode {
  const monthsByChild = months ?? [];
  const [openKeys, setOpenKeys] = useState<ReadonlySet<number>>(new Set());
  const [isShowingAll, setIsShowingAll] = useState(false);
  const errorKeys = Object.keys(errors).join(',');

  // A section with a problem opens by itself, so the message is never hidden.
  useEffect(() => {
    const failing = Object.keys(errors).map(Number);
    if (failing.length > 0) setOpenKeys((current) => new Set([...current, ...failing]));
  }, [errorKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  function patch(key: number, change: Partial<CompanionDraft>): void {
    onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)));
  }

  function toggle(key: number): void {
    setOpenKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function renderDocument(draft: CompanionDraft, base: string): ReactNode {
    const id = `${base}-document`;
    if (draft.storedDocumentMasked !== null && !draft.isReplacingDocument) {
      return (
        <PortalField id={id} label={t('booking.companions.document')} icon="shield" hint={t('booking.companions.documentStored')} error={undefined}>
          <span className="document-stored">
            <input id={id} value={draft.storedDocumentMasked} readOnly />
            <button type="button" className="btn btn-secondary" onClick={() => patch(draft.key, { isReplacingDocument: true, document: '' })}>{t('booking.companions.documentReplace')}</button>
          </span>
        </PortalField>
      );
    }
    return (
      <PortalField id={id} label={t('booking.companions.document')} icon="shield" error={errors[draft.key]?.document}>
        <input id={id} autoComplete="off" spellCheck={false} maxLength={30} value={draft.document} aria-invalid={errors[draft.key]?.document !== undefined} aria-describedby={`${id}Error`}
          onChange={(event) => patch(draft.key, { document: formatCompanionDocumentInput(event.target.value) })} />
      </PortalField>
    );
  }

  if (drafts.length === 0) return null;
  const hasHidden = !isShowingAll && drafts.length > VISIBLE_LIMIT;
  const failingKeys = new Set(Object.keys(errors).map(Number));
  const visibleDrafts = hasHidden ? drafts.filter((draft, position) => position < VISIBLE_LIMIT || failingKeys.has(draft.key)) : drafts;
  const filledCount = drafts.filter((draft) => !isDraftEmpty(draft)).length;
  return (
    <section className="companions-accordion" aria-labelledby={`${idPrefix}CompanionsTitle`}>
      <h4 className="companions-title" id={`${idPrefix}CompanionsTitle`}><Icon name="users" />{t('booking.companions.title')} <em>{isCompany ? t('booking.companions.titleCompany') : t('booking.common.optional')}</em></h4>
      <p className="booking-hint">{isCompany
        ? t('booking.companions.hintCompany')
        : filledCount === 0 ? t('booking.companions.hintEmpty') : t('booking.companions.hintProgress', { filled: filledCount, total: drafts.length })}</p>
      {onPickHistory === undefined ? null : <CompanionHistoryChips idPrefix={idPrefix} drafts={drafts} onPick={onPickHistory} />}
      <ul className="accordion-list">
        {visibleDrafts.map((draft) => {
          const base = `${idPrefix}Companion${draft.key}`;
          const found = errors[draft.key];
          const isOpen = openKeys.has(draft.key);
          const isFilled = !isDraftEmpty(draft);
          return (
            <li key={draft.key} className={`accordion-item${isOpen ? ' is-open' : ''}${found === undefined ? '' : ' has-error'}`}>
              <h5 className="accordion-heading">
                <button type="button" className="accordion-trigger" id={`${base}-trigger`} title={titleOf({ draft, drafts, months: monthsByChild })} aria-expanded={isOpen} aria-controls={`${base}-panel`} onClick={() => toggle(draft.key)}>
                  <PartyIcon kind={kindOf(draft)} />
                  <span className="accordion-title">{titleOf({ draft, drafts, months: monthsByChild })}</span>
                  {draft.name.trim() !== '' && <span className="accordion-name">{draft.name.trim()}</span>}
                  <span className={`accordion-chip${isFilled ? ' is-filled' : ''}${found === undefined ? '' : ' is-error'}`}>
                    <Icon name={found !== undefined ? 'x-circle' : isFilled ? 'check-circle' : 'edit'} />{found !== undefined ? t('booking.companions.chipMissing') : isFilled ? t('booking.companions.chipFilled') : t('booking.companions.chipOptional')}
                  </span>
                  <Icon name="chevron-down" className="accordion-chevron" />
                </button>
              </h5>
              <div className="accordion-panel" id={`${base}-panel`} role="region" aria-labelledby={`${base}-trigger`} hidden={!isOpen}>
                <div className="guest-form companion-fields">
                  <PortalField id={`${base}-name`} label={t('booking.companions.name')} icon="user" error={found?.name}>
                    <input id={`${base}-name`} autoComplete="off" maxLength={120} value={draft.name} aria-invalid={found?.name !== undefined} aria-describedby={`${base}-nameError`}
                      onBlur={() => patch(draft.key, { name: normalizePersonName(draft.name) })} onChange={(event) => patch(draft.key, { name: event.target.value })} />
                  </PortalField>
                  {draft.ageGroup === 'child' && found?.childAge !== undefined && <span className="field-error" role="alert">{found.childAge}</span>}
                  {isCompany ? renderDocument(draft, base) : null}
                  {isCompany && draft.ageGroup === 'adult' ? (
                    <PortalField id={`${base}-phone`} label={t('booking.companions.phone')} icon="phone" error={found?.phone}>
                      <input id={`${base}-phone`} type="tel" inputMode="tel" autoComplete="off" placeholder="(00) 99999-9999" value={draft.phone} aria-invalid={found?.phone !== undefined} aria-describedby={`${base}-phoneError`}
                        onChange={(event) => patch(draft.key, { phone: maskPhone(event.target.value) })} />
                    </PortalField>
                  ) : null}
                  <div className="form-field">
                    <span className="field-label" id={`${base}-genderLabel`}><Icon name="user" />{t('booking.companions.gender')} <em>{t('booking.common.optional')}</em></span>
                    <GenderPicker id={`${base}-gender`} label={t('booking.companions.gender')} value={draft.gender} onChange={(gender) => patch(draft.key, { gender })} />
                    <small className="field-hint">{t('offers.welcome.purpose')}</small>
                  </div>
                  <PortalField id={`${base}-birthDate`} label={t('booking.companions.birthDate')} icon="calendar" hint={t('booking.common.optional')} error={undefined}>
                    <BirthDateInput id={`${base}-birthDate`} value={draft.birthDate} nextId={`${base}-diet`} onChange={(birthDate) => patch(draft.key, { birthDate })} />
                  </PortalField>
                  <PortalField id={`${base}-diet`} label={t('booking.companions.diet')} icon="utensils" hint={t('booking.common.optional')} error={undefined}>
                    <input id={`${base}-diet`} maxLength={200} value={draft.dietaryNotes} onChange={(event) => patch(draft.key, { dietaryNotes: event.target.value })} />
                  </PortalField>
                  <PortalField id={`${base}-notes`} label={t('booking.companions.notes')} icon="message" hint={t('booking.common.optional')} error={undefined}>
                    <input id={`${base}-notes`} maxLength={300} value={draft.notes} onChange={(event) => patch(draft.key, { notes: event.target.value })} />
                  </PortalField>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {hasHidden ? <button type="button" className="btn btn-secondary companions-more" onClick={() => setIsShowingAll(true)}><Icon name="users" /><span>{t('booking.companions.showMore', { count: drafts.length - VISIBLE_LIMIT })}</span></button> : null}
    </section>
  );
}
