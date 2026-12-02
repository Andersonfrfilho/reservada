// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../i18n/messages';
import { Icon } from './Icon';

export function SeeAllLink({ type, count }: { readonly type: string; readonly count: number }): ReactNode {
  return (
    <div className="see-all-row">
      <Link className="btn btn-ghost" to={`/produtos?tipo=${type}`}><Icon name="arrow-right" /><span>{t('offers.seeAll', { count })}</span></Link>
    </div>
  );
}
