// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import {
  connectChannel, createChannelRoomsFromUnits, fetchChannelConnection, fetchChannelRooms, removeChannelConnection, sendChannelRoomContent, testChannelConnection, type ChannelConnection,
} from '@/api/channelConnectionApi';
import { listPackages } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/connection.css';
import '@/styles/channels.css';

import { ChannelPricingBlock } from './ChannelPricingBlock';
import { ChannelLinksTable } from './ChannelLinksTable';
import { ChannelStatusCard } from './ChannelStatusCard';
import { ChannelWebhookSecret } from './ChannelWebhookSecret';
import { CHANNEL_TEST_MESSAGE, describeRoomCreation } from './channelLabels';

type ConnectedChannel = Extract<ChannelConnection, { isConfigured: true }>;

function ConnectForm({ onConnected }: { readonly onConnected: (connection: ChannelConnection) => void }): ReactNode {
  const toast = useToast();
  const [propertyId, setPropertyId] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const canSubmit = /^\d+$/.test(propertyId.trim()) && inviteCode.trim() !== '';

  async function handleConnect(): Promise<void> {
    setIsSaving(true);
    setError(undefined);
    try {
      onConnected(await connectChannel({ propertyId: Number(propertyId.trim()), inviteCode: inviteCode.trim() }));
      setInviteCode('');
      toast.success('Beds24 conectada.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <p className="muted">Na Beds24, em Configurações → Marketplace → API, gere um convite com permissão de reservas, calendário e propriedades (leitura e escrita em propriedades, para o painel criar os quartos). O convite vale 24 horas e é trocado aqui, no servidor: ele não fica guardado.</p>
      <div className="form-grid">
        <Field label="Código da propriedade na Beds24">{(props) => <input {...props} inputMode="numeric" autoComplete="off" maxLength={12} value={propertyId} onChange={(event) => setPropertyId(event.target.value)} />}</Field>
        <Field label="Convite da Beds24" error={error}>{(props) => <input {...props} type="password" autoComplete="off" spellCheck={false} maxLength={400} value={inviteCode} onChange={(event) => { setInviteCode(event.target.value); setError(undefined); }} />}</Field>
      </div>
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !canSubmit} onClick={() => void handleConnect()}><Icon name="plug" />{isSaving ? 'Conectando…' : 'Conectar'}</button>
      </div>
    </>
  );
}

function ConnectedView({ connection, onChanged }: { readonly connection: ConnectedChannel; readonly onChanged: (connection: ChannelConnection) => void }): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const packages = useResource(listPackages, []);
  const rooms = useResource(fetchChannelRooms, [connection.updatedAt]);
  const [isBusy, setIsBusy] = useState(false);
  const units = (packages.data ?? []).filter((item) => item.category === 'lodging');
  const linkedUnits = new Set(connection.links.map((link) => link.packageId));
  // The category decides: only active lodging units go to the portals (events and the menu never do).
  const unitsWithoutRoom = units.filter((item) => !item.isPaused && !linkedUnits.has(item.id));
  const linksKey = `${connection.updatedAt}:${connection.links.map((link) => `${link.packageId}=${link.externalRoomId}`).join(',')}`;
  const packageNames = new Map((packages.data ?? []).map((item) => [item.id, item.name]));

  async function handleTest(): Promise<void> {
    setIsBusy(true);
    try {
      const outcome = await testChannelConnection();
      const description = CHANNEL_TEST_MESSAGE[outcome.status];
      if (description.isOk) toast.success(description.message(outcome.roomCount));
      else toast.error(description.message(outcome.roomCount));
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSendContent(): Promise<void> {
    const isConfirmed = await confirm({
      title: 'Enviar os textos dos quartos para a Beds24?',
      message: 'Para cada unidade ligada a um quarto, a descrição, as comodidades, o que está incluso e as observações do pacote substituem o texto do quarto na Beds24 (é o que o Airbnb recebe com o tipo de sincronização "Tudo"). As fotos não vão: a Beds24 ainda não aceita fotos pela API, então elas entram direto no painel dela.',
      confirmLabel: 'Enviar textos',
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    try {
      const outcome = await sendChannelRoomContent();
      const skipped = outcome.skippedCount > 0 ? ` ${outcome.skippedCount} ${outcome.skippedCount === 1 ? 'unidade ficou' : 'unidades ficaram'} de fora por não ter quarto ligado.` : '';
      if (outcome.sentCount > 0) toast.success(`Textos enviados para ${outcome.sentCount} ${outcome.sentCount === 1 ? 'quarto' : 'quartos'}.${skipped}`);
      else toast.error(`Nenhuma unidade está ligada a um quarto.${skipped}`);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleCreateRooms(): Promise<void> {
    const names = unitsWithoutRoom.map((item) => item.name).join(', ');
    const isConfirmed = await confirm({
      title: `Criar ${unitsWithoutRoom.length === 1 ? '1 quarto' : `${unitsWithoutRoom.length} quartos`} na Beds24?`,
      message: `Para cada unidade de hospedagem sem quarto (${names}) será criado um quarto com o mesmo nome na sua propriedade da Beds24 e ligado aqui. Se já existir um quarto livre com o mesmo nome, ele é ligado sem criar outro. As datas e os preços seguem sozinhos em cerca de 1 minuto. Depois, ligue cada quarto aos anúncios no Channel Manager da Beds24.`,
      confirmLabel: 'Criar e ligar',
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    try {
      const outcome = await createChannelRoomsFromUnits();
      onChanged(outcome.summary);
      rooms.reload();
      const description = describeRoomCreation(outcome);
      if (description.isOk) toast.success(description.message);
      else toast.error(description.message);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({ title: 'Desconectar a Beds24?', message: 'O convite e o segredo guardados serão apagados e as ligações com os quartos também. Os portais deixam de receber datas e preços daqui; reservas que já entraram na agenda continuam.', confirmLabel: 'Desconectar', isDestructive: true });
    if (!isConfirmed) return;
    setIsBusy(true);
    try {
      onChanged(await removeChannelConnection());
      toast.success('Beds24 desconectada.');
    } catch (caught) {
      toast.error(errorMessage(caught));
      setIsBusy(false);
    }
  }

  return (
    <>
      <ChannelStatusCard connection={connection} packageNames={packageNames} />
      <div className="channel-actions">
        <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void handleTest()}><Icon name="check" />Testar conexão</button>
        <button type="button" className="btn btn-danger btn-small" disabled={isBusy} onClick={() => void handleRemove()}><Icon name="trash" />Desconectar</button>
      </div>
      <h3 className="channel-subtitle">Unidades e quartos</h3>
      <p className="muted">Escolha qual quarto da Beds24 corresponde a cada unidade. Só as unidades ligadas são vendidas nos portais.</p>
      {packages.data && unitsWithoutRoom.length > 0 ? (
        <div className="channel-actions">
          <button type="button" className="btn btn-primary btn-small" aria-busy={isBusy} disabled={isBusy} onClick={() => void handleCreateRooms()}><Icon name="plus" />Criar quartos na Beds24 ({unitsWithoutRoom.length})</button>
          <span className="muted">Cria e liga um quarto para cada unidade de hospedagem ativa que ainda não tem quarto.</span>
        </div>
      ) : null}
      {connection.links.length > 0 ? (
        <div className="channel-actions">
          <button type="button" className="btn btn-secondary btn-small" aria-busy={isBusy} disabled={isBusy} onClick={() => void handleSendContent()}><Icon name="send" />Enviar textos dos quartos</button>
          <span className="muted">Descrição, comodidades e observações de cada unidade ligada vão para o quarto na Beds24. Fotos ficam no painel da Beds24.</span>
        </div>
      ) : null}
      {rooms.error ? <ErrorState message={rooms.error} onRetry={rooms.reload} /> : null}
      {(packages.isLoading || rooms.isLoading) && !rooms.data ? <LoadingState /> : null}
      {rooms.data && packages.data ? <ChannelLinksTable key={linksKey} units={units} rooms={rooms.data} links={connection.links} onSaved={() => void fetchChannelConnection().then(onChanged)} /> : null}
      <ChannelPricingBlock key={connection.updatedAt} pricing={connection.pricing} onSaved={onChanged} />
      <ChannelWebhookSecret webhookUrl={connection.webhookUrl} onGenerated={() => undefined} />
    </>
  );
}

// The company's Beds24 account: the form never gets a secret back, only the state of the link, the last send and the last read.
export function ChannelConnectionSection(): ReactNode {
  const resource = useResource(fetchChannelConnection, []);
  const connection = resource.data;
  if (resource.isLoading && !connection) return <LoadingState />;
  if (resource.error && !connection) return <ErrorState message={resource.error} onRetry={resource.reload} />;
  if (!connection) return null;
  return (
    <section className="card company-card" aria-labelledby="company-channel-connection">
      <h2 id="company-channel-connection">Portais de reserva (Beds24)</h2>
      <p className="hint">As datas, os preços e as regras de estadia saem daqui para Booking.com, Airbnb, Expedia e Decolar sozinhos, em poucos minutos. As reservas feitas nos portais entram na agenda em até 10 minutos.</p>
      {connection.isConfigured ? <ConnectedView connection={connection} onChanged={resource.setData} /> : <ConnectForm onConnected={resource.setData} />}
    </section>
  );
}
