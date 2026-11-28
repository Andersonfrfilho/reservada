// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AccountButtonProps, AccountControls, AccountFieldProps } from '@adatechnology/user-ui';
import type { ReactNode } from 'react';

// The account forms of `@adatechnology/user-ui` draw their inputs and buttons through these, so they look like the rest of the panel.
function AccountField({ id, label, type = 'text', value, onChange, error, hint, autoComplete, inputMode }: AccountFieldProps): ReactNode {
  const descriptionId = error || hint ? `${id}-desc` : undefined;
  return (
    <div className={error ? 'field has-error' : 'field'}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} value={value} autoComplete={autoComplete} inputMode={inputMode} aria-invalid={Boolean(error)} aria-describedby={descriptionId} onChange={(event) => onChange(event.target.value)} />
      {error ? <small id={descriptionId} className="field-error">{error}</small> : hint ? <small id={descriptionId}>{hint}</small> : null}
    </div>
  );
}

function AccountButton({ children, type = 'button', variant = 'primary', isDisabled, onClick, href }: AccountButtonProps): ReactNode {
  const className = variant === 'primary' ? 'btn btn-primary' : 'btn btn-secondary';
  if (href) return <a className={className} href={href} target="_blank" rel="noreferrer">{children}</a>;
  return <button type={type} className={className} disabled={isDisabled} onClick={onClick}>{children}</button>;
}

export const PANEL_ACCOUNT_CONTROLS: AccountControls = { Field: AccountField, Button: AccountButton };
