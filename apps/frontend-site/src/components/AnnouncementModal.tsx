// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import type { Announcement } from '../api/types';
import { BrandImage } from './BrandImage';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { dismissAnnouncement } from '../lib/announcementDismissal';
import { toInternalPath } from '../lib/internalLink';
import { ROUTER_BASENAME } from '../lib/constants';
import { t } from '../i18n/messages';
import { readMotionMs } from '../lib/motion';
import { useCampaign, useCampaignDialog } from '../campaign/CampaignContext';
import { isSafeUrl } from '../lib/safeUrl';
import '../styles/announcement.css';

type AnnouncementModalProps = {
  readonly announcement: Announcement;
  readonly onClose: () => void;
};

export function AnnouncementModal({ announcement, onClose }: AnnouncementModalProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const isClosingRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const handleClose = useCallback((): void => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    dismissAnnouncement(announcement);
    setIsClosing(true);
    window.setTimeout(onClose, readMotionMs('--motion-fast'));
  }, [announcement, onClose]);
  useFocusTrap(dialogRef, handleClose);
  const navigate = useNavigate();
  const campaign = useCampaign();
  const openCampaignDialog = useCampaignDialog();
  const internalPath = toInternalPath({ url: announcement.buttonUrl, origin: window.location.origin, basename: ROUTER_BASENAME });

  function handleLinkClick(event: MouseEvent<HTMLAnchorElement>): void {
    handleClose();
    if (internalPath === undefined || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(internalPath);
  }

  const conditions = announcement.conditions.trim() === '' ? t('site.announcement.fallbackConditions') : announcement.conditions;
  const hasLink = announcement.buttonUrl.trim() !== '' && isSafeUrl(announcement.buttonUrl);
  const buttonLabel = announcement.buttonLabel.trim() === '' ? t('site.announcement.dismiss') : announcement.buttonLabel;

  return (
    <div className={isClosing ? 'ann-overlay is-closing' : 'ann-overlay'} onMouseDown={(event) => event.target === event.currentTarget && handleClose()}>
      <div className="ann-dialog" data-preview-field="announcement" role="dialog" aria-modal="true" aria-labelledby="ann-title" tabIndex={-1} ref={dialogRef}>
        <div className="ann-inner">
          <BrandImage variant="logo" className="ann-logo" alt="" />
          <h2 id="ann-title" className="ann-title">{announcement.title}</h2>
          <svg className="ann-ornament" viewBox="0 0 200 20" aria-hidden="true" focusable="false">
            <path d="M5 10h60c10 0 14-8 22-8 6 0 8 6 3 8 5 2 3 8-3 8-8 0-12-8-22-8M195 10h-60c-10 0-14-8-22-8-6 0-8 6-3 8-5 2-3 8 3 8 8 0 12-8 22-8" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M100 5l4 5-4 5-4-5z" fill="currentColor" />
          </svg>
          <p className="ann-message">{announcement.message}</p>
          {campaign !== undefined ? (
            <button type="button" className="ann-badge ann-badge-button" aria-haspopup="dialog" onClick={() => { handleClose(); openCampaignDialog(); }}>
              <strong>{t('campaign.dialog.percentBadge', { percent: campaign.discountPercent })}</strong>
              {announcement.discountText.trim() !== '' && <span> {announcement.discountText}</span>}
            </button>
          ) : announcement.discountText.trim() !== '' && <p className="ann-badge">{announcement.discountText}</p>}
          <p className="ann-conditions"><strong>{t('site.announcement.conditions')}</strong> {conditions}</p>
          {hasLink ? (
            <a className="ann-button" data-autofocus href={announcement.buttonUrl} onClick={handleLinkClick}>{buttonLabel}</a>
          ) : (
            <button type="button" className="ann-button" data-autofocus onClick={handleClose}>{buttonLabel}</button>
          )}
        </div>
      </div>
    </div>
  );
}
