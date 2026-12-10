// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';

type CribSwitchProps = { readonly id: string; readonly label: string; readonly isOn: boolean; readonly onChange: (isOn: boolean) => void };

// House switch (button with role="switch"): the word, the state in words and the colour move together.
export function CribSwitch({ id, label, isOn, onChange }: CribSwitchProps): ReactNode {
  return (
    <button type="button" id={id} role="switch" title={label} aria-checked={isOn} className={`crib-switch${isOn ? ' is-on' : ''}`} onClick={() => onChange(!isOn)}>
      <span className="crib-switch-track" aria-hidden="true"><span className="crib-switch-thumb" /></span>
      <span className="crib-switch-label">{label}</span>
      <span className="crib-switch-state">{isOn ? t('showcase.switch.yes') : t('showcase.switch.no')}</span>
    </button>
  );
}
