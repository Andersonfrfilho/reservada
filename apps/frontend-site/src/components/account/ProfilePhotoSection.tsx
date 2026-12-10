// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestMe } from '../../api/types';
import { useGuest } from '../../context/GuestContext';
import { t } from '../../i18n/messages';
import { ProfilePhotoError, prepareProfilePhoto } from '../../lib/profilePhoto';
import { Icon } from '../../showcase/components/Icon';
import { AccountSection, FormFeedback } from './AccountSection';
import { GuestAvatar } from './GuestAvatar';
import { useAccountSubmit } from './useAccountSubmit';

export function ProfilePhotoSection({ guest }: { readonly guest: GuestMe }): ReactNode {
  const { refresh } = useGuest();
  const action = useAccountSubmit();
  const input = useRef<HTMLInputElement>(null);
  const [wasRemoved, setWasRemoved] = useState(false);
  const hasPhoto = (guest.photoVersion ?? null) !== null;

  async function handleChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setWasRemoved(false);
    await action.submit(async () => {
      const photo = await prepareProfilePhoto(file).catch((error: unknown) => {
        throw error instanceof ProfilePhotoError ? new Error(t(error.reason === 'not-image' ? 'account.profilePhoto.notImage' : 'account.profilePhoto.unreadable')) : error;
      });
      await publicApi.uploadGuestPhoto(photo);
      await refresh();
    });
  }

  async function handleRemove(): Promise<void> {
    await action.submit(async () => {
      await publicApi.removeGuestPhoto();
      await refresh();
    });
    setWasRemoved(true);
  }

  return (
    <AccountSection icon="user" title={t('account.profilePhoto.title')}>
      <div className="account-photo">
        <GuestAvatar guest={guest} className="avatar avatar-large" />
        <div className="account-photo-actions">
          <p className="stay-line">{t('account.profilePhoto.hint')}</p>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => void handleChange(event)} />
          <div className="account-photo-buttons">
            <button type="button" className="btn btn-primary" disabled={action.isSending} onClick={() => input.current?.click()}>
              <Icon name="edit" />{action.isSending ? t('account.profilePhoto.saving') : t(hasPhoto ? 'account.profilePhoto.change' : 'account.profilePhoto.choose')}
            </button>
            {hasPhoto && <button type="button" className="btn btn-ghost" disabled={action.isSending} onClick={() => void handleRemove()}><Icon name="x-circle" />{t('account.profilePhoto.remove')}</button>}
          </div>
        </div>
      </div>
      <FormFeedback error={action.error} isDone={action.isDone} successText={t(wasRemoved ? 'account.profilePhoto.removed' : 'account.profilePhoto.success')} />
    </AccountSection>
  );
}
