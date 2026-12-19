// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { googleCalendarApi, type GoogleCalendarKind, type GoogleCalendarState } from '@/api/googleCalendarApi';
import { formatDateTime } from '@/lib/format';
import { Chip } from '@/ui/Chip';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

const POLL_MS = 5_000;
const RETURN_PARAM = 'google';

function hasWork(state: GoogleCalendarState): boolean {
  return state.connection !== null && (state.queue.pending > 0 || state.queue.retrying > 0 || !state.connection.hasCalendar);
}

// Meu perfil > Google Agenda: connect the own Google account, choose what goes in, and see (and redo) what did not go. Hidden when the integration is off here.
export function GoogleCalendarSection(): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [state, setState] = useState<GoogleCalendarState>();
  const [isBusy, setIsBusy] = useState(false);
  const isAnnounced = useRef(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      setState(await googleCalendarApi.state());
    } catch {
      // No permission (or a failure): the section stays out of the way, the rest of the profile works.
      setState((current) => current ?? { isAvailable: false, kindOptions: [], connection: null, queue: { pending: 0, retrying: 0, failed: 0, nextAttemptAt: null }, waiting: [], failedJobs: [] });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!state || !hasWork(state)) return undefined;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [state, load]);

  // Back from Google: say how it went once, then clean the address.
  useEffect(() => {
    if (!state || isAnnounced.current) return;
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get(RETURN_PARAM);
    if (!outcome) return;
    isAnnounced.current = true;
    if (outcome === 'ok') toast.success('Google Agenda conectado. Criando a agenda e enviando o que está à frente…');
    else toast.error('Não foi possível conectar o Google Agenda. Tente de novo.');
    url.searchParams.delete(RETURN_PARAM);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [state, toast]);

  async function run(action: () => Promise<unknown>, success?: string): Promise<void> {
    setIsBusy(true);
    try {
      await action();
      if (success) toast.success(success);
      await load();
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleConnect(): Promise<void> {
    setIsBusy(true);
    try {
      window.location.assign((await googleCalendarApi.connect()).url);
    } catch (error: unknown) {
      toast.error(errorMessage(error));
      setIsBusy(false);
    }
  }

  async function handleDisconnect(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Desconectar o Google Agenda?', message: 'Os envios param e o acesso é revogado no Google. A agenda criada continua na sua conta; apague por lá se não quiser mais.', confirmLabel: 'Desconectar', isDestructive: true });
    if (isConfirmed) await run(() => googleCalendarApi.disconnect(false), 'Google Agenda desconectado.');
  }

  function toggleKind(kind: GoogleCalendarKind, isOn: boolean): void {
    const current = state?.connection?.kinds ?? [];
    const next = isOn ? [...current, kind] : current.filter((candidate) => candidate !== kind);
    void run(() => googleCalendarApi.setKinds(next));
  }

  if (!state?.isAvailable) return null;
  const { connection, queue } = state;
  return (
    <section className="profile-section" aria-labelledby="google-calendar-title">
      <h2 id="google-calendar-title">Google Agenda</h2>
      <p className="muted">Chegadas, saídas, mesas, pedidos, visitas e aniversários na sua própria agenda do Google, numa agenda só para isso. Vai só o primeiro nome do hóspede, o código e o pacote: nada de telefone, e-mail, CPF ou dado sensível.</p>
      {!connection ? (
        <div className="company-actions"><button type="button" className="btn btn-primary" disabled={isBusy} onClick={() => void handleConnect()}><Icon name="calendar" />Conectar Google Agenda</button></div>
      ) : (
        <>
          <p className="profile-current">
            <span>{connection.accountHint ?? 'Conta do Google'}</span>
            <Chip tone={connection.status === 'connected' ? 'green' : 'red'}>{connection.status === 'connected' ? 'Conectado' : 'Precisa reconectar'}</Chip>
          </p>
          {connection.problem ? <p className="field-error" role="alert">{connection.problem}</p> : null}
          {connection.status === 'needs_reconnect' ? <div className="company-actions"><button type="button" className="btn btn-primary" disabled={isBusy} onClick={() => void handleConnect()}><Icon name="calendar" />Conectar de novo</button></div> : null}
          <fieldset className="google-kinds" disabled={isBusy}>
            <legend className="muted">O que enviar</legend>
            {state.kindOptions.map((option) => <Toggle key={option.kind} label={option.label} isChecked={connection.kinds.includes(option.kind)} onChange={(isOn) => toggleKind(option.kind, isOn)} />)}
          </fieldset>
          <div className="google-status" role="status" aria-live="polite">
            <p className="muted">
              {connection.lastSyncedAt ? `Último envio: ${formatDateTime(connection.lastSyncedAt)}.` : 'Nada enviado ainda.'}{' '}
              {queue.pending > 0 ? `${queue.pending} na fila. ` : ''}
              {queue.retrying > 0 && queue.nextAttemptAt ? `Aguardando nova tentativa (próxima às ${formatDateTime(queue.nextAttemptAt)}). ` : ''}
              {!connection.hasCalendar && connection.status === 'connected' ? 'Criando a agenda…' : ''}
            </p>
            {state.waiting.length > 0 ? (
              <ul className="google-jobs">{state.waiting.map((job) => <li key={job.id}>{job.what}: tentativa {job.attempts} de {job.maximumAttempts}, próxima às {formatDateTime(job.nextAttemptAt)}</li>)}</ul>
            ) : null}
            {state.failedJobs.length > 0 ? (
              <>
                <p><strong>{queue.failed === 1 ? '1 envio falhou' : `${queue.failed} envios falharam`}</strong></p>
                <ul className="google-jobs">
                  {state.failedJobs.map((job) => (
                    <li key={job.id}>
                      <span>{job.what}: {job.reason}</span>
                      <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void run(() => googleCalendarApi.retry(job.id), 'Enviando de novo.')}><Icon name="send" />Reprocessar</button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
          <div className="company-actions">
            <button type="button" className="btn btn-secondary" disabled={isBusy} onClick={() => void run(() => googleCalendarApi.reprocess(), 'Conferindo tudo de novo.')}><Icon name="send" />{queue.failed > 0 ? 'Reprocessar tudo' : 'Conferir tudo de novo'}</button>
            <button type="button" className="btn btn-danger-outline" disabled={isBusy} onClick={() => void handleDisconnect()}>Desconectar</button>
          </div>
        </>
      )}
    </section>
  );
}
