// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { Announcement } from '@/api/types';

const FALLBACK_CONDITIONS = 'Condições completas em breve';

export function AnnouncementPreview({ announcement }: { announcement: Announcement }): ReactNode {
  return (
    <div className="popup-preview">
      <p className="preview-label">Prévia do aviso no site</p>
      <div key={announcement.isEnabled ? 'on' : 'off'} className="popup-card">
        <h3>{announcement.title || 'Título do aviso'}</h3>
        {announcement.discountText ? <span className="popup-discount">{announcement.discountText}</span> : null}
        <p>{announcement.message || 'A mensagem do aviso aparece aqui.'}</p>
        <p className="popup-conditions">{announcement.conditions.trim() || FALLBACK_CONDITIONS}</p>
        {announcement.buttonLabel ? <span className="btn btn-primary">{announcement.buttonLabel}</span> : null}
      </div>
    </div>
  );
}
