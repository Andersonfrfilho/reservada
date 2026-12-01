// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getPackageOffer, type PackageOffer } from '@/api/packageOfferApi';
import { useResource } from '@/hooks/useResource';
import { Modal } from '@/ui/Modal';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { conversationsSdkApi } from './conversationsSdkApi';

type PackageOfferDialogProps = { readonly conversationId: string; readonly onClose: () => void };
type PackageOfferFormProps = PackageOfferDialogProps & { readonly offer: PackageOffer };

function PackageOfferForm({ conversationId, offer, onClose }: PackageOfferFormProps): ReactNode {
  const toast = useToast();
  const [text, setText] = useState(offer.text);
  const [isSending, setIsSending] = useState(false);

  async function handleSend(): Promise<void> {
    setIsSending(true);
    try {
      await conversationsSdkApi.sendMessage(conversationId, text.trim());
      toast.success('Pacotes enviados ao cliente.');
      onClose();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSending(false);
    }
  }

  if (offer.packages.length === 0) {
    return <p className="hint">Nenhum pacote comporta esse grupo nessas datas. Confira as datas e as pessoas no resumo, ou ofereça outra data ao cliente.</p>;
  }
  return (
    <>
      <p className="hint">{offer.packages.length === 1 ? '1 pacote cabe' : `${offer.packages.length} pacotes cabem`} nas datas e no grupo que o cliente informou. Revise a mensagem e envie.</p>
      <label className="field">
        <span className="field-label">Mensagem para o cliente</span>
        <textarea rows={12} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" disabled={isSending || text.trim() === ''} aria-busy={isSending} onClick={() => void handleSend()}>Enviar ao cliente</button>
      </div>
    </>
  );
}

// For a guest who did not pick a package ("Ainda não sei"): the packages that fit the dates and the group, ready to send.
export function PackageOfferDialog({ conversationId, onClose }: PackageOfferDialogProps): ReactNode {
  const resource = useResource(() => getPackageOffer(conversationId), [conversationId]);
  return (
    <Modal title="Enviar pacotes disponíveis" onClose={onClose} isWide>
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error && !resource.data ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data ? <PackageOfferForm conversationId={conversationId} offer={resource.data} onClose={onClose} /> : null}
    </Modal>
  );
}
