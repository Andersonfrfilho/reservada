// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';
import '@/styles/connection.css';

import { EvolutionQrDialog } from './EvolutionQrDialog';
import { evolutionLinesApi, type EvolutionLine } from './evolutionLinesApi';

const STATUS_REFRESH_MILLISECONDS = 30_000;

export function EvolutionReconnectNotice(): ReactNode {
  const [unpaired, setUnpaired] = useState<readonly EvolutionLine[]>([]);
  const [scanning, setScanning] = useState<EvolutionLine>();
  const toast = useToast();
  const scanningId = scanning?.id;

  useEffect(() => {
    let active = true;
    let checking = false;
    async function checkStatus(): Promise<void> {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const status = await evolutionLinesApi.list();
        if (active) setUnpaired(status.lines.filter((line) => line.needsReconnect));
      } catch {
        // Keep the last confirmed status when the request fails between checks.
      } finally {
        checking = false;
      }
    }

    void checkStatus();
    const timer = window.setInterval(() => void checkStatus(), STATUS_REFRESH_MILLISECONDS);
    document.addEventListener('visibilitychange', checkStatus);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkStatus);
    };
  }, []);

  const handleConnected = useCallback(() => {
    setUnpaired((current) => current.filter((line) => line.id !== scanningId));
    setScanning(undefined);
    toast.success('Linha do Evolution reconectada.');
  }, [scanningId, toast]);

  return (
    <>
      {unpaired.length > 0 && !scanning ? (
        <aside className="evolution-reconnect-notice" aria-label="Reconexão do WhatsApp" aria-live="polite">
          <div className="evolution-reconnect-title"><Icon name="plug" /><strong>Reconecte o WhatsApp</strong></div>
          {unpaired.map((line) => (
            <div key={line.id} className="evolution-reconnect-line">
              <span>{line.label}</span>
              <button type="button" className="btn btn-primary btn-small" onClick={() => setScanning(line)}>Mostrar QR Code</button>
            </div>
          ))}
        </aside>
      ) : null}
      {scanning ? <EvolutionQrDialog lineId={scanning.id} label={scanning.label} onConnected={handleConnected} onClose={() => setScanning(undefined)} /> : null}
    </>
  );
}
