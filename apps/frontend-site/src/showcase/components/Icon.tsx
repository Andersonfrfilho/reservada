// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { SITE_ASSET_PREFIX } from '../../lib/constants';

const SPRITE_URL = `${SITE_ASSET_PREFIX}icons.svg`;

type IconProps = { readonly name: string; readonly className?: string };

// Icons from the prototype sprite (the prototype → public/icons.svg).
export function Icon({ name, className }: IconProps): ReactNode {
  return (
    <svg className={className === undefined ? 'icon' : `icon ${className}`} aria-hidden="true" focusable="false">
      <use href={`${SPRITE_URL}#i-${name}`} />
    </svg>
  );
}
