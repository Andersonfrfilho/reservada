// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import type { TeamRoleFieldProps } from '@adatechnology/user-ui';

import { SelectMenu } from '@/ui/SelectMenu';

// The role field of the team forms (`renderRoleField` of `@adatechnology/user-ui`): the panel's menu with one line per role, never the native list.
export function renderRoleField({ id, label, value, options, onChange }: TeamRoleFieldProps): ReactNode {
  return (
    <div className="field role-field">
      <label htmlFor={id}>{label}</label>
      <SelectMenu id={id} label={label} value={value} onChange={onChange}
        options={options.map((option) => ({ id: option.value, label: option.label, ...(option.description ? { description: option.description } : {}) }))} />
    </div>
  );
}
