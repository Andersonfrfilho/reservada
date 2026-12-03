// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { CancellationBand } from '@/api/bookingRulesApi';
import { Icon } from '@/ui/Icon';
import { Stepper } from '@/ui/Stepper';

import { pluralize, type FieldErrors } from './bookingRulesDraft';

const MAXIMUM_BAND_DAYS = 730;
const MAXIMUM_BANDS = 10;

type CancellationBandsEditorProps = {
  readonly bands: readonly CancellationBand[];
  readonly errors: FieldErrors;
  readonly onChange: (bands: CancellationBand[]) => void;
};

export function CancellationBandsEditor({ bands, errors, onChange }: CancellationBandsEditorProps): ReactNode {
  function handleBandChange(index: number, changes: Partial<CancellationBand>): void {
    onChange(bands.map((band, position) => (position === index ? { ...band, ...changes } : band)));
  }

  function handleAdd(): void {
    const last = bands[bands.length - 1];
    onChange([...bands, { minDaysBeforeCheckIn: Math.max((last?.minDaysBeforeCheckIn ?? 1) - 1, 0), refundPercent: 0 }]);
  }

  return (
    <fieldset className="bands-editor">
      <legend>Faixas de cancelamento</legend>
      <p className="hint">Do maior prazo para o menor. Quem cancela com pelo menos esses dias de antecedência recebe de volta a porcentagem da faixa; abaixo da última faixa, nada é devolvido.</p>
      {errors['cancellationBands'] ? <p role="alert" className="field-error">{errors['cancellationBands']}</p> : null}
      <ol className="bands-list">
        {bands.map((band, index) => (
          <li key={index} className="band-row">
            <span className="band-title">Faixa {index + 1}</span>
            <Stepper label={`Faixa ${index + 1}: antecedência`} value={band.minDaysBeforeCheckIn} minimum={0} maximum={MAXIMUM_BAND_DAYS}
              unit={(value) => pluralize(value, 'dia ou mais', 'dias ou mais')} onChange={(minDaysBeforeCheckIn) => handleBandChange(index, { minDaysBeforeCheckIn })} />
            <Stepper label={`Faixa ${index + 1}: devolução`} value={band.refundPercent} minimum={0} maximum={100}
              unit={() => '% devolvido'} onChange={(refundPercent) => handleBandChange(index, { refundPercent })} />
            <button type="button" className="btn btn-secondary band-remove" aria-label={`Remover faixa ${index + 1}`} disabled={bands.length <= 1} onClick={() => onChange(bands.filter((_, position) => position !== index))}><Icon name="trash" />Remover</button>
            {errors[`cancellationBands.${index}.minDaysBeforeCheckIn`] ? <small role="alert" className="field-error band-error">{errors[`cancellationBands.${index}.minDaysBeforeCheckIn`]}</small> : null}
          </li>
        ))}
      </ol>
      <button type="button" className="btn btn-secondary" disabled={bands.length >= MAXIMUM_BANDS} onClick={handleAdd}><Icon name="plus" />Adicionar faixa</button>
    </fieldset>
  );
}
