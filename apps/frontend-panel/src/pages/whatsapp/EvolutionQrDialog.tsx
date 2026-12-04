// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { Modal } from '@/ui/Modal';

import { evolutionLinesApi, type EvolutionQr } from './evolutionLinesApi';

type EvolutionQrDialogProps = { readonly lineId: string; readonly label: string; readonly onConnected: () => void; readonly onClose: () => void };

// The QR from WhatsApp lasts about 20 s: ask again every few seconds, and close by itself once the phone has connected.
const REFRESH_MILLISECONDS = 5_000;

export function EvolutionQrDialog({ lineId, label, onConnected, onClose }: EvolutionQrDialogProps): ReactNode {
  const [qr, setQr] = useState<EvolutionQr | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    async function refresh(): Promise<void> {
      try {
        const next = await evolutionLinesApi.qrCode(lineId);
        if (!isActive) return;
        setQr(next);
        setError(undefined);
        if (next.state === 'open') onConnected();
      } catch (cause: unknown) {
        if (isActive) setError(cause instanceof Error ? cause.message : 'Não foi possível gerar o QR code.');
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MILLISECONDS);
    return () => {
      isActive = false;
      window.clearInterval(timer);
    };
  }, [lineId, onConnected]);

  return (
    <Modal title={`Conectar ${label}`} onClose={onClose}>
      <div className="evolution-qr">
        <ol className="evolution-qr-steps">
          <li>No celular da linha, abra o WhatsApp.</li>
          <li>Toque em <strong>Configurações → Aparelhos conectados → Conectar um aparelho</strong>.</li>
          <li>Aponte a câmera para o código abaixo. Ele se renova sozinho.</li>
        </ol>
        <div className="evolution-qr-frame" aria-live="polite">
          {qr?.qrBase64 ? <img src={qr.qrBase64} alt="QR code para conectar a linha no WhatsApp" width={264} height={264} /> : <span className="muted">{error ?? 'Gerando o QR code…'}</span>}
        </div>
        {qr?.pairingCode ? <p className="muted">Sem câmera? Use "Conectar com número de telefone" e digite o código <code className="evolution-qr-code">{qr.pairingCode}</code></p> : null}
        {qr?.qrBase64 && error ? <p className="field-error">{error}</p> : null}
      </div>
    </Modal>
  );
}
