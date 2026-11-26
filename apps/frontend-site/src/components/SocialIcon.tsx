// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SocialNetwork } from '../lib/socialLinks';
import { BrandIcon } from './BrandIcon';

export function SocialIcon({ network }: { network: SocialNetwork }): ReactNode {
  return <BrandIcon brand={network} />;
}
