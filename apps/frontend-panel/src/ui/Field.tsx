// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, type ReactNode } from 'react';

type FieldProps = {
  label: string;
  hint?: string;
  error?: string | undefined;
  children: (controlProps: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': boolean }) => ReactNode;
};

export function Field({ label, hint, error, children }: FieldProps): ReactNode {
  const id = useId();
  const descriptionId = hint || error ? `${id}-desc` : undefined;
  return (
    <div className={error ? 'field has-error' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': descriptionId, 'aria-invalid': Boolean(error) })}
      {error ? <small id={descriptionId} className="field-error">{error}</small> : hint ? <small id={descriptionId}>{hint}</small> : null}
    </div>
  );
}

type ToggleProps = { label: string; isChecked: boolean; onChange: (isChecked: boolean) => void; isDisabled?: boolean };

export function Toggle({ label, isChecked, onChange, isDisabled = false }: ToggleProps): ReactNode {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={isChecked} disabled={isDisabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
