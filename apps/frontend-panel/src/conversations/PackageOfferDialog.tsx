// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { getPackageOffer, type PackageOffer } from '@/api/packageOfferApi';
import { useResource } from '@/hooks/useResource';
import { Modal } from '@/ui/Modal';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import { conversationsSdkApi } from './conversationsSdkApi';
import { PackagePicker } from './PackagePicker';

type PackageOfferDialogProps = { readonly conversationId: string; readonly onClose: () => void };
type PackageOfferFormProps = PackageOfferDialogProps & { readonly offer: PackageOffer };

function PackageOfferForm({ conversationId, offer, onClose }: PackageOfferFormProps): ReactNode {
  const toast = useToast();
  const [selectedIds, setSelectedIds] = useState<readonly string[]>(offer.selectedIds);
  const [text, setText] = useState(offer.text);
  const [isSending, setIsSending] = useState(false);
  const fittingCount = offer.packages.filter((item) => item.fits).length;

  async function handleSelectionChange(ids: string[]): Promise<void> {
    setSelectedIds(ids);
    try {
      setText((await getPackageOffer(conversationId, ids)).text);
    } catch (caught) {
      toast.error(errorMessage(caught));
    }
  }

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

  return (
    <div className="package-offer">
      <p className="hint">
        {fittingCount === 0 ? 'Nenhum pacote cabe nas datas e no grupo que o cliente informou. Escolha os que quiser oferecer.'
          : `${fittingCount === 1 ? '1 pacote cabe' : `${fittingCount} pacotes cabem`} nas datas e no grupo que o cliente informou e já vêm marcados.`}
      </p>
      <PackagePicker packages={offer.packages} selectedIds={selectedIds} onChange={(ids) => void handleSelectionChange(ids)} />
      <label className="field">
        <span className="field-label">Mensagem para o cliente</span>
        <textarea rows={10} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <p className="hint">A mensagem acompanha os pacotes escolhidos. Edite depois de escolher.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" disabled={isSending || selectedIds.length === 0 || text.trim() === ''} aria-busy={isSending} onClick={() => void handleSend()}>Enviar ao cliente</button>
      </div>
    </div>
  );
}

// For a guest who did not pick a package ("Ainda não sei"): choose the packages to offer (the ones that fit come ticked) and send.
export function PackageOfferDialog({ conversationId, onClose }: PackageOfferDialogProps): ReactNode {
  const resource = useResource(() => getPackageOffer(conversationId), [conversationId]);
  return (
    <Modal title="Enviar pacotes ao cliente" onClose={onClose} isWide>
      {resource.isLoading && !resource.data ? <LoadingState /> : null}
      {resource.error && !resource.data ? <ErrorState message={resource.error} onRetry={resource.reload} /> : null}
      {resource.data ? <PackageOfferForm conversationId={conversationId} offer={resource.data} onClose={onClose} /> : null}
    </Modal>
  );
}
