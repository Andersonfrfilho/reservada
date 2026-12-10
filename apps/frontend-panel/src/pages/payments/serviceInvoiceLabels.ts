// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { IconName } from '@/ui/Icon';

import type { ChipTone } from '@/ui/Chip';

// Each status of a note in the team's words, with its color and icon (status is never only color).
export const INVOICE_STATUS_VIEW: Readonly<Record<string, { readonly label: string; readonly tone: ChipTone; readonly icon: IconName }>> = {
  requested: { label: 'Na fila', tone: 'amber', icon: 'clock' },
  scheduled: { label: 'Agendada', tone: 'amber', icon: 'clock' },
  synchronized: { label: 'Na prefeitura', tone: 'amber', icon: 'clock' },
  authorized: { label: 'Emitida', tone: 'green', icon: 'check' },
  processing_cancellation: { label: 'Cancelando', tone: 'amber', icon: 'clock' },
  canceled: { label: 'Cancelada', tone: 'gray', icon: 'close' },
  cancellation_denied: { label: 'Cancelamento negado', tone: 'red', icon: 'alert' },
  error: { label: 'Erro', tone: 'red', icon: 'alert' },
};
