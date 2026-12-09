// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { useGuest } from '../../context/GuestContext';
import { useSitePresentation } from '../../context/SiteContext';
import { useAnimatedClose } from '../../hooks/useAnimatedClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useTableBookingForm } from '../../hooks/useTableBookingForm';
import { describePartyDraft } from '../../lib/party';
import { listTimePeriods } from '../../lib/tableHours';
import { useBusinessHours } from '../hooks/useBusinessHours';
import { useDishMenu } from '../hooks/useDishMenu';
import { useScrollLock } from '../hooks/useScrollLock';
import { t } from '../../i18n/messages';
import { parseIso } from '../stayDates';
import { DiscardConfirmation } from './DiscardConfirmation';
import { DraftRestoredNote } from './DraftRestoredNote';
import { listDraftLines, sumDraft, toOrderLines, type DishDraft } from './DishPicker';
import { Icon } from './Icon';
import { TableBookingDishStep, type DishFilter } from './TableBookingDishStep';
import { TableBookingFooter } from './TableBookingFooter';
import { TableBookingProgress, type TableBookingStep } from './TableBookingProgress';
import { TableBookingReviewStep } from './TableBookingReviewStep';
import { TableBookingSuccess } from './TableBookingSuccess';
import { TableBookingTableStep } from './TableBookingTableStep';

type TableBookingDialogProps = { readonly onClose: () => void };

const STEP_HEADING_KEYS = { table: 'table.dialog.stepTable', dishes: 'table.dialog.stepDishes', review: 'table.dialog.stepReview' } as const;
const EMPTY_FILTER: DishFilter = { query: '', sectionName: '' };

// Stepped table booking: the table and who books, optional dishes, then a review. Server validation is unchanged.
export function TableBookingDialog({ onClose: onCloseNow }: TableBookingDialogProps): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isFirstStep = useRef(true);
  const { guest } = useGuest();
  const form = useTableBookingForm();
  const { values, result } = form;
  const [step, setStep] = useState<TableBookingStep>('table');
  const [draft, setDraft] = useState<DishDraft>({});
  const [filter, setFilter] = useState<DishFilter>(EMPTY_FILTER);
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  const hours = useBusinessHours();
  const date = parseIso(values.date);
  const configured = useSitePresentation().tableBooking?.slots;
  const periods = useMemo(() => (date === undefined ? [] : listTimePeriods({ hours, date, now: new Date(), configured })), [hours, date, configured]);
  const menu = useDishMenu({ date: values.date, time: values.time });
  const lines = menu.status === 'ready' ? listDraftLines({ draft, menu: menu.menu }) : [];
  const totalCents = menu.status === 'ready' ? sumDraft({ draft, menu: menu.menu }) : 0;
  const isDirty = values.date !== '' || values.time !== '' || values.guestCpf !== '' || values.notes !== '' || lines.length > 0 || (guest === undefined && (values.guestName !== '' || values.guestPhone !== ''));

  function requestClose(): void {
    if (result !== undefined || !isDirty) onClose();
    else setIsConfirmingClose(true);
  }

  const latestEscape = useRef(requestClose);
  latestEscape.current = isConfirmingClose ? () => setIsConfirmingClose(false) : requestClose;
  const handleEscape = useCallback(() => latestEscape.current(), []);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  useEffect(() => {
    if (isFirstStep.current) { isFirstStep.current = false; return; }
    bodyRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [step]);

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) requestClose();
  }

  function handleDateChange(next: string): void {
    form.setField('date', next);
    form.setField('time', '');
    setDraft({});
  }

  function handleTimeChange(time: string): void {
    form.setField('time', time);
    setDraft({});
  }

  function goBack(): void {
    setStep(step === 'review' ? 'dishes' : 'table');
  }

  function goNext(): void {
    if (step === 'table' && form.validateTableStep()) setStep('dishes');
    else if (step === 'dishes') setStep('review');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (step === 'review') void form.submit(toOrderLines(draft));
    else goNext();
  }

  return (
    <div className={`checkout-scrim${isClosing ? ' is-closing' : ''}`} onClick={handleScrimClick}>
      <div className="checkout portal-dialog order-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">{t('table.dialog.title')}</h2>
          <button type="button" className="icon-button" aria-label={t('table.dialog.close')} onClick={requestClose}><Icon name="x" /></button>
        </header>
        {result !== undefined ? (
          <div className="checkout-body"><div className="checkout-stage"><TableBookingSuccess result={result} date={date} time={values.time} partyLabel={describePartyDraft(form.partyState.party, t)} onClose={onClose} /></div></div>
        ) : (
          <form className="order-form" noValidate onSubmit={handleSubmit}>
            <TableBookingProgress step={step} />
            <div className="checkout-body" ref={bodyRef}>
              <div className="checkout-stage is-wide">
                <h3 className="step-heading" tabIndex={-1} ref={headingRef}>{t(STEP_HEADING_KEYS[step])}</h3>
                {step === 'table' && <>
                  <DraftRestoredNote draft={form.draft} />
                  <p className="portal-note"><Icon name="utensils" /><span>{t('table.dialog.requestNote')}</span></p>
                  <TableBookingTableStep form={form} hours={hours} periods={periods} onDateChange={handleDateChange} onTimeChange={handleTimeChange} />
                </>}
                {step === 'dishes' && <TableBookingDishStep menu={menu} draft={draft} lines={lines} totalCents={totalCents} filter={filter} isSummaryOpen={isSummaryOpen} onFilterChange={setFilter} onDraftChange={setDraft} onSummaryToggle={() => setIsSummaryOpen((current) => !current)} />}
                {step === 'review' && <TableBookingReviewStep form={form} lines={lines} totalCents={totalCents} onEdit={setStep} />}
              </div>
            </div>
            <TableBookingFooter step={step} totalCents={totalCents} hasDishes={lines.length > 0} isSubmitting={form.isSubmitting} onBack={goBack} onNext={goNext} />
          </form>
        )}
        {isConfirmingClose && <DiscardConfirmation onKeepEditing={() => setIsConfirmingClose(false)} onDiscard={onClose} />}
      </div>
    </div>
  );
}

