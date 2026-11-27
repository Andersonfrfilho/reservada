// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

type SwitchRowProps = { readonly label: string; readonly hint: string; readonly isOn: boolean; readonly onToggle: () => void };

export function SwitchRow({ label, hint, isOn, onToggle }: SwitchRowProps): ReactNode {
  return (
    <div className="bell-switch-row">
      <div className="bell-switch-text"><strong>{label}</strong><small>{hint}</small></div>
      <button type="button" role="switch" aria-checked={isOn} aria-label={label} className={isOn ? 'bell-switch is-on' : 'bell-switch'} onClick={onToggle}>
        <span className="bell-switch-state">{isOn ? 'Ligado' : 'Desligado'}</span><span className="bell-switch-knob" aria-hidden="true" />
      </button>
    </div>
  );
}
