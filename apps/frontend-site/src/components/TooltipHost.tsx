// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect } from 'react';

import { startTooltips } from '../lib/tooltip';
import '../styles/tooltip.css';

// Mounts the shared tooltip once for the whole site.
export function TooltipHost(): null {
  useEffect(() => startTooltips(), []);
  return null;
}
