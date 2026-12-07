// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { GuestMe } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from '../../showcase/components/Icon';
import { useWhatsAppUrl } from '../../showcase/hooks/useWhatsAppUrl';
import { AccountSection } from './AccountSection';

// Identity data (name, CPF) is read-only: the API refuses changes, and a correction goes through the team.
export function ProfileNameSection({ guest }: { readonly guest: GuestMe }): ReactNode {
  const whatsAppUrl = useWhatsAppUrl();
  return (
    <AccountSection icon="user" title={t('account.profileName.title')}>
      <p className="stay-line"><Icon name="lock" /><strong>{guest.name}</strong></p>
      <p className="stay-line">{t('account.profileName.hint')}</p>
      {whatsAppUrl !== undefined && <a className="btn btn-ghost" href={whatsAppUrl} target="_blank" rel="noreferrer"><Icon name="whatsapp" />{t('account.profileName.contact')}</a>}
    </AccountSection>
  );
}
