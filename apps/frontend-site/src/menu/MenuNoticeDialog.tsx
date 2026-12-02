// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';

import type { SiteMenuNotice } from '../api/types';
import { t } from '../i18n/messages';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { markMenuNoticeSeen } from './menuNoticeSession';

type MenuNoticeDialogProps = { readonly notice: SiteMenuNotice; readonly onClose: () => void };

export function MenuNoticeDialog({ notice, onClose }: MenuNoticeDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);

  function handleClose(): void {
    markMenuNoticeSeen();
    onClose();
  }

  useFocusTrap(dialogRef, handleClose);
  return (
    <div className="menu-notice-overlay" onMouseDown={(event) => event.target === event.currentTarget && handleClose()}>
      <div className="menu-notice" role="dialog" aria-modal="true" aria-labelledby="menu-notice-title" tabIndex={-1} ref={dialogRef} data-preview-field="menuNotice">
        <h2 id="menu-notice-title">{notice.title}</h2>
        <p>{notice.message}</p>
        <button type="button" className="btn btn-primary" data-autofocus onClick={handleClose}>{notice.buttonLabel.trim() === '' ? t('menu.noticeDefaultButton') : notice.buttonLabel}</button>
      </div>
    </div>
  );
}
