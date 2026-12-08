// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { ReservationStatus } from '../../api/types';
import { t } from '../../i18n/messages';
import { buildJourney, hasMethodHint, type JourneyInput, type JourneyPaymentMethod, type JourneyStep } from '../../lib/reservationJourney';
import { Icon } from './Icon';
import { TipTarget } from './TipTarget';

import '../../styles/showcase/journey.css';

type ReservationJourneyProps = {
  readonly status: ReservationStatus;
  readonly isPrepaid: boolean;
  readonly paymentOutcome?: JourneyInput['paymentOutcome'];
  readonly paymentMethod?: JourneyPaymentMethod | null | undefined;
  readonly deadline?: string | undefined;
};

function hintOf(step: JourneyStep, paymentMethod: JourneyPaymentMethod | null | undefined): string {
  const hint = t(`journey.hint.${step.id}`);
  if (paymentMethod == null || !hasMethodHint(step.id)) return hint;
  return `${hint} ${t(`journey.method.${step.id}.${paymentMethod}`)}`;
}

function markerOf(step: JourneyStep, position: number): ReactNode {
  if (step.state === 'done') return <Icon name="check" />;
  if (step.state === 'deviation') return <Icon name="x" />;
  return <span aria-hidden="true">{position}</span>;
}

// The reservation's way from the request to Confirmada: numbered steps (vertical on narrow cards), a progress bar, and a hint on every step (hover, keyboard focus, touch).
export function ReservationJourney({ status, isPrepaid, paymentOutcome, paymentMethod, deadline }: ReservationJourneyProps): ReactNode {
  const journey = buildJourney({ status, isPrepaid, paymentOutcome });
  const currentStep = journey.steps[journey.currentPosition - 1];
  const currentLabel = t(`journey.step.${journey.currentId}`);
  const progressText = journey.isDeviation ? t('journey.ended', { label: currentLabel }) : t('journey.stepOf', { current: journey.currentPosition, total: journey.steps.length, label: currentLabel });
  const toneClass = journey.isDeviation ? ` is-${journey.currentId}` : '';
  return (
    <section className={`journey${toneClass}`} aria-label={t('journey.label')}>
      <progress className="journey-bar" max={100} value={journey.percent} aria-label={t('journey.label')} aria-valuetext={progressText} />
      <ol className="journey-steps">
        {journey.steps.map((step, index) => (
          <li key={step.id} className={`journey-step is-${step.state}${step.state === 'deviation' ? ` is-${step.id}` : ''}`} aria-current={index + 1 === journey.currentPosition ? 'step' : undefined}>
            <TipTarget className="journey-tip" tip={hintOf(step, paymentMethod)}>
              <span className="journey-marker">{markerOf(step, index + 1)}</span>
              <span className="journey-label">{t(`journey.step.${step.id}`)}<span className="visually-hidden">, {t(`journey.state.${step.state === 'deviation' ? 'current' : step.state}`)}</span></span>
            </TipTarget>
          </li>
        ))}
      </ol>
      {/* Awaiting payment the note never names a way to pay: the reservation can still change it, and the payment panel shows the real one. */}
      {currentStep !== undefined && (
        <p className="journey-note">
          <span>{hintOf(currentStep, currentStep.id === 'payment' ? null : paymentMethod)}</span>
          {status === 'awaiting_payment' && deadline !== undefined && <strong> {t('journey.deadline', { deadline })}</strong>}
        </p>
      )}
    </section>
  );
}
