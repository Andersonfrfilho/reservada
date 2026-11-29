// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { t } from '../i18n/messages';
import { measurePassword } from '../lib/passwordStrength';
import { Icon } from '../showcase/components/Icon';

type PasswordInputProps = {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly autoComplete: 'current-password' | 'new-password';
  readonly shouldShowStrength?: boolean;
};

// Password field with a show/hide button; the strength line is only a hint, the server decides what is accepted.
export function PasswordInput({ id, value, onChange, autoComplete, shouldShowStrength = false }: PasswordInputProps): ReactNode {
  const [isVisible, setIsVisible] = useState(false);
  const strength = measurePassword(value);
  return (
    <>
      <span className="password-input">
        <input id={id} type={isVisible ? 'text' : 'password'} autoComplete={autoComplete} required value={value} onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="password-toggle" aria-pressed={isVisible} aria-label={isVisible ? t('account.password.hide') : t('account.password.show')} onClick={() => setIsVisible((current) => !current)}>
          <Icon name={isVisible ? 'eye-off' : 'eye'} />
        </button>
      </span>
      {shouldShowStrength && (
        <span className={`password-strength is-${strength.level}`} id={`${id}-strength`} role="status">
          <span className="password-strength-bar" aria-hidden="true"><i style={{ width: `${(strength.score / 3) * 100}%` }} /></span>
          <span>{strength.label}</span>
        </span>
      )}
    </>
  );
}
