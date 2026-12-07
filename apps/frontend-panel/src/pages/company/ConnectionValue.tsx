// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

type ConnectionValueProps = { readonly id: string; readonly value: string };

// A value the owner copies elsewhere: shown whole, wrapped, so it can be checked by eye before pasting.
export function ConnectionValue({ id, value }: ConnectionValueProps): ReactNode {
  return <output id={id} className="connection-value" tabIndex={0}>{value}</output>;
}
