// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { DeletionRequestState } from '../api/types';
import { formatDate as formatIsoDate } from '../lib/format';
import { Icon } from '../showcase/components/Icon';

import '../styles/legal.css';

// Profile tab: asks the team to erase the account and the data. Nothing is deleted on the spot; the request waits for a person.
export function DeletionRequestCard(): ReactNode {
  const [state, setState] = useState<DeletionRequestState | undefined>(undefined);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchDeletionRequest().then((current) => { if (isActive) setState(current); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);

  async function handleConfirm(): Promise<void> {
    setIsSending(true);
    setError(undefined);
    try {
      setState(await publicApi.requestDeletion());
      setIsConfirming(false);
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section className="deletion-card" aria-labelledby="deletionTitle">
      <h3 id="deletionTitle"><Icon name="lock" />Seus dados</h3>
      {state?.status === 'pending' ? (
        <p className="portal-note" role="status">
          <Icon name="check-circle" />
          <span>Pedido de exclusão enviado{state.requestedAt === null ? '' : ` em ${formatIsoDate(state.requestedAt.slice(0, 10))}`}. A equipe responde até {state.deadlineOn === null ? '15 dias' : formatIsoDate(state.deadlineOn)}.</span>
        </p>
      ) : (
        <>
          <p>Você pode pedir que a equipe apague a sua conta e os seus dados. Alguns registros podem ser mantidos por obrigação legal. <Link to="/exclusao-de-dados">Saiba como funciona</Link>.</p>
          {!isConfirming && <button type="button" className="btn btn-ghost" onClick={() => setIsConfirming(true)}><Icon name="x-circle" /><span>Excluir minha conta e meus dados</span></button>}
          {isConfirming && (
            <div role="alertdialog" aria-labelledby="deletionConfirm">
              <p id="deletionConfirm"><strong>Tem certeza?</strong> Enviamos o pedido para a equipe e você será avisado quando terminar. Reservas futuras podem precisar ser canceladas antes.</p>
              <div className="checkout-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setIsConfirming(false)} disabled={isSending}><span>Voltar</span></button>
                <button type="button" className="btn btn-primary" aria-busy={isSending} disabled={isSending} onClick={() => void handleConfirm()}><Icon name="check" /><span>{isSending ? 'Enviando…' : 'Sim, enviar o pedido'}</span></button>
              </div>
            </div>
          )}
          {error !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}
        </>
      )}
    </section>
  );
}
