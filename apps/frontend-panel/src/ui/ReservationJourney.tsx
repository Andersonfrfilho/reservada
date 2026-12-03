// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { ReservationStatus } from '@/api/types';
import { buildJourney, hasMethodHint, type JourneyPaymentIssue, type JourneyPaymentMethod, type JourneyStep } from '@/lib/reservationJourney';
import { JOURNEY_ARIA_LABEL, JOURNEY_METHOD_HINT, JOURNEY_STATE_LABEL, JOURNEY_STEP_HINT, JOURNEY_STEP_LABEL } from '@/lib/reservationJourneyTexts';

import { Icon } from './Icon';
import { Tooltip } from './Tooltip';

import './reservationJourney.css';

type ReservationJourneyProps = {
  readonly status: ReservationStatus;
  readonly isPrepaid: boolean;
  readonly paymentMethod?: JourneyPaymentMethod | undefined;
  readonly paymentIssue?: JourneyPaymentIssue | undefined;
  readonly isPaymentMissing?: boolean | undefined;
};

function hintOf(step: JourneyStep, paymentMethod: JourneyPaymentMethod | undefined): string {
  const hint = JOURNEY_STEP_HINT[step.id];
  if (paymentMethod === undefined || !hasMethodHint(step.id)) return hint;
  return `${hint} ${JOURNEY_METHOD_HINT[step.id][paymentMethod]}`;
}

function markerOf(step: JourneyStep, position: number): ReactNode {
  if (step.state === 'done') return <Icon name="check" />;
  if (step.state === 'deviation') return <Icon name="close" />;
  return <span aria-hidden="true">{position}</span>;
}

// The reservation's way from the request to Confirmada: numbered steps (vertical on narrow screens), a progress bar and a hint on every step.
export function ReservationJourney({ status, isPrepaid, paymentMethod, paymentIssue, isPaymentMissing }: ReservationJourneyProps): ReactNode {
  const journey = buildJourney({ status, isPrepaid, paymentIssue, isPaymentMissing });
  const currentStep = journey.steps[journey.currentPosition - 1];
  const currentLabel = JOURNEY_STEP_LABEL[journey.currentId];
  const progressText = journey.isDeviation ? `Encerrada: ${currentLabel}` : `Etapa ${journey.currentPosition} de ${journey.steps.length}: ${currentLabel}`;
  return (
    <section className={`journey${journey.isDeviation ? ` is-${journey.currentId}` : ''}`} aria-label={JOURNEY_ARIA_LABEL}>
      <progress className="journey-bar" max={100} value={journey.percent} aria-label={JOURNEY_ARIA_LABEL} aria-valuetext={progressText} />
      <ol className="journey-steps">
        {journey.steps.map((step, index) => (
          <li key={step.id} className={`journey-step is-${step.state}`} aria-current={index + 1 === journey.currentPosition ? 'step' : undefined}>
            <Tooltip text={hintOf(step, paymentMethod)} isWide isFocusable>
              <span className="journey-marker">{markerOf(step, index + 1)}</span>
              <span className="journey-label">{JOURNEY_STEP_LABEL[step.id]}<span className="visually-hidden">, {JOURNEY_STATE_LABEL[step.state]}</span></span>
            </Tooltip>
          </li>
        ))}
      </ol>
      {currentStep !== undefined ? <p className="journey-note">{hintOf(currentStep, paymentMethod)}</p> : null}
    </section>
  );
}
