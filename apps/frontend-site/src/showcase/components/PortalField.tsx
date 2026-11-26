// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Icon } from './Icon';

type PortalFieldProps = {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly hint?: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
};

// Same markup as the prototype's portal form field (docs/preview/assets/portal-actions.js, fieldHtml).
export function PortalField({ id, label, icon, hint, error, children }: PortalFieldProps): ReactNode {
  return (
    <div className="form-field">
      <label htmlFor={id}>
        <Icon name={icon} />
        {label}
        {hint !== undefined && <em>{hint}</em>}
      </label>
      {children}
      <span className="field-error" id={`${id}Error`} role="alert">{error ?? ''}</span>
    </div>
  );
}
