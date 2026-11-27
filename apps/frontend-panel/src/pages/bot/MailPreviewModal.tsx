// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { getCapturedMail } from '@/api/messagesApi';
import { useResource } from '@/hooks/useResource';
import { formatDateTime } from '@/lib/format';
import { Modal } from '@/ui/Modal';
import { ErrorState, LoadingState } from '@/ui/StateViews';

// The captured message as the guest would read it; the sandbox keeps whatever the e-mail carries from running here.
export function MailPreviewModal({ mailId, onClose }: { readonly mailId: string; readonly onClose: () => void }): ReactNode {
  const mail = useResource(() => getCapturedMail(mailId), [mailId]);
  return (
    <Modal title="E-mail capturado (teste)" onClose={onClose} isWide>
      {mail.isLoading && !mail.data ? <LoadingState label="Abrindo o e-mail…" /> : null}
      {mail.error && !mail.data ? <ErrorState message={mail.error} onRetry={mail.reload} /> : null}
      {mail.data ? (
        <div className="mail-preview">
          <dl className="mail-preview-head">
            <div><dt>Para</dt><dd>{mail.data.toMasked}</dd></div>
            <div><dt>Assunto</dt><dd>{mail.data.subject}</dd></div>
            <div><dt>Quando</dt><dd>{formatDateTime(mail.data.createdAt)}</dd></div>
          </dl>
          <iframe className="mail-preview-frame" title="Prévia do e-mail" sandbox="" src={mail.data.previewUrl} />
        </div>
      ) : null}
    </Modal>
  );
}
