// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';
import { ReportPostDialog, useContentPublicApi, useContentText } from '@adatechnology/content-ui';

import { Icon } from '../showcase/components/Icon';

// "Denunciar" on guest posts; the dialog, validation and error messages come from content-ui.
export function GuestPostReport({ postId }: { readonly postId: string }): ReactNode {
  const api = useContentPublicApi();
  const { messages } = useContentText();
  const [isOpen, setIsOpen] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const reportPost = api.reportPost?.bind(api);
  if (!reportPost) return null;
  if (isSent) return <p className="news-report-sent" role="status">{messages.reportSent}</p>;
  return (
    <div className="news-report">
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setIsOpen(true)}><Icon name="shield" /><span>{messages.reportButton}</span></button>
      {isOpen && <ReportPostDialog postId={postId} onReport={reportPost} onSent={() => { setIsOpen(false); setIsSent(true); }} onClose={() => setIsOpen(false)} />}
    </div>
  );
}
