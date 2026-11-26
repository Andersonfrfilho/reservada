// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

const SPRITE_URL = `${import.meta.env.BASE_URL}icons.svg`;

type SpriteIconProps = { readonly name: string; readonly className?: string };

// Same sprite and names the public site renders (copy of the site's icons.svg), so a stored icon name looks identical in both.
export function SpriteIcon({ name, className }: SpriteIconProps): ReactNode {
  return (
    <svg className={className === undefined ? 'icon' : `icon ${className}`} aria-hidden="true" focusable="false">
      <use href={`${SPRITE_URL}#i-${name}`} />
    </svg>
  );
}
