// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { useSiteBrand } from '../../context/SiteContext';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';

type PhotoPlaceholderProps = { readonly icon?: string; readonly className?: string };

// Stands in for a product photo: palette background with the company's symbol from the runtime branding
// (the product's own when none is set), or the unit-type icon if the symbol cannot be drawn. Fills its slot.
export function PhotoPlaceholder({ icon = 'camera', className }: PhotoPlaceholderProps): ReactNode {
  const { urlOf } = useSiteBrand();
  const [hasBrokenMark, setHasBrokenMark] = useState(false);
  return (
    <div className={className === undefined ? 'photo-placeholder' : `photo-placeholder ${className}`} role="img" aria-label={t('offers.photo.unavailable')}>
      {hasBrokenMark
        ? <Icon name={icon} />
        : <img src={urlOf('mark')} alt="" width="120" height="120" onError={() => setHasBrokenMark(true)} />}
    </div>
  );
}
