// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import {
  createChannelRoomsFromUnits, fetchChannelConnection, fetchChannelRooms, sendChannelRoomContent, type ChannelConnection,
} from '@/api/channelConnectionApi';
import { listPackages } from '@/api/catalogApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { ErrorState, LoadingState } from '@/ui/StateViews';
import { useToast } from '@/ui/Toast';

import '@/styles/connection.css';
import '@/styles/channels.css';

import { ChannelConnectForm } from './ChannelConnectForm';
import { ChannelPricingBlock } from './ChannelPricingBlock';
import { ChannelLinksTable } from './ChannelLinksTable';
import { ChannelPropertyCard } from './ChannelPropertyCard';
import { ChannelWebhookSecret } from './ChannelWebhookSecret';
import { describeFailures, describeRoomCreation } from './channelLabels';

type ConnectedChannel = Extract<ChannelConnection, { isConfigured: true }>;

type UnitToCreate = { readonly id: string; readonly name: string; readonly connectionId: string };

function ConnectedView({ connection, onChanged }: { readonly connection: ConnectedChannel; readonly onChanged: (connection: ChannelConnection) => void }): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const { connections: properties, links } = connection;
  const packages = useResource(listPackages, []);
  const rooms = useResource(fetchChannelRooms, [properties.map((property) => `${property.id}:${property.updatedAt}`).join(',')]);
  const [isBusy, setIsBusy] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const hasSeveral = properties.length > 1;
  // The category decides: only lodging units go to the portals (events and the menu never do).
  const units = (packages.data ?? []).filter((item) => item.category === 'lodging');
  const packageNames = new Map((packages.data ?? []).map((item) => [item.id, item.name]));
  const linksKey = `${properties.map((property) => property.id).join(',')}|${links.map((link) => `${link.packageId}=${link.connectionId}:${link.externalRoomId}`).sort().join(',')}`;
  const linkedUnitsOf = (connectionId: string): string[] => links.filter((link) => link.connectionId === connectionId).map((link) => packageNames.get(link.packageId) ?? 'Unidade');
  const propertyNumberOf = (connectionId: string): number | undefined => properties.find((property) => property.id === connectionId)?.propertyId;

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
      const sent = `Textos enviados para ${outcome.sentCount} ${outcome.sentCount === 1 ? 'quarto' : 'quartos'}.${skipped}`;
      if (outcome.failures.length > 0) toast.error(`${sent} ${describeFailures(outcome.failures)}`);
      else if (outcome.sentCount > 0) toast.success(sent);
      else toast.error(`Nenhuma unidade está ligada a um quarto.${skipped}`);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleCreateRooms(targets: readonly UnitToCreate[]): Promise<void> {
    const names = targets.map((unit) => (hasSeveral ? `${unit.name} na propriedade ${propertyNumberOf(unit.connectionId)}` : unit.name)).join(', ');
    const isConfirmed = await confirm({
      title: `Criar ${targets.length === 1 ? '1 quarto' : `${targets.length} quartos`} na Beds24?`,
      message: `Para cada unidade sem quarto (${names}) será criado um quarto com o mesmo nome na Beds24 e ligado aqui. Se já existir um quarto livre com o mesmo nome, ele é ligado sem criar outro. As datas e os preços seguem sozinhos em cerca de 1 minuto. Depois, ligue cada quarto aos anúncios no Channel Manager da Beds24.`,
      confirmLabel: 'Criar e ligar',
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    try {
      const outcome = await createChannelRoomsFromUnits(targets.map((unit) => ({ packageId: unit.id, connectionId: unit.connectionId })));
      onChanged(outcome.summary);
      rooms.reload();
      const description = describeRoomCreation(outcome);
      if (outcome.failures.length > 0) toast.error(`${description.message} ${describeFailures(outcome.failures)}`);
      else if (description.isOk) toast.success(description.message);
      else toast.error(description.message);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <>
      <ul className="channel-properties" aria-label="Propriedades da Beds24 conectadas">
        {properties.map((property) => <ChannelPropertyCard key={property.id} property={property} packageNames={packageNames} {...(hasSeveral && packages.data ? { linkedUnits: linkedUnitsOf(property.id) } : {})} onRemoved={onChanged} />)}
      </ul>
      {isAdding
        ? <ChannelConnectForm properties={properties} onCancel={() => setIsAdding(false)} onConnected={(next) => { setIsAdding(false); onChanged(next); }} />
        : <div className="channel-actions"><button type="button" className="btn btn-secondary btn-small" onClick={() => setIsAdding(true)}><Icon name="plus" />Adicionar propriedade</button></div>}
      <h3 className="channel-subtitle">Unidades e quartos</h3>
      <p className="muted">{hasSeveral ? 'Escolha em qual propriedade cada unidade fica e qual é o quarto dela. Só as unidades ligadas são vendidas nos portais.' : 'Escolha qual quarto da Beds24 corresponde a cada unidade. Só as unidades ligadas são vendidas nos portais.'}</p>
      {rooms.error ? <ErrorState message={rooms.error} onRetry={rooms.reload} /> : null}
      {rooms.data && rooms.data.failures.length > 0 ? <p className="channel-error" role="alert">{describeFailures(rooms.data.failures)}</p> : null}
      {(packages.isLoading || rooms.isLoading) && !rooms.data ? <LoadingState /> : null}
      {rooms.data && packages.data ? <ChannelLinksTable key={linksKey} units={units} properties={properties} rooms={rooms.data.rooms} links={links} isBusy={isBusy} onSaved={onChanged} onCreateRooms={(targets) => void handleCreateRooms(targets)} /> : null}
      {links.length > 0 ? (
        <div className="channel-actions">
          <button type="button" className="btn btn-secondary btn-small" aria-busy={isBusy} disabled={isBusy} onClick={() => void handleSendContent()}><Icon name="send" />Enviar textos dos quartos</button>
          <span className="muted">Descrição, comodidades e observações de cada unidade ligada vão para o quarto na Beds24. Fotos ficam no painel da Beds24.</span>
        </div>
      ) : null}
      <ChannelPricingBlock key={JSON.stringify(connection.pricing)} pricing={connection.pricing} onSaved={onChanged} />
      <ChannelWebhookSecret webhookUrl={connection.webhookUrl} properties={properties} />
    </>
  );
}

// The company's Beds24 properties: the form never gets a secret back, only the state of the link, the last send and the last read.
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
      {connection.isConfigured ? <ConnectedView connection={connection} onChanged={resource.setData} /> : <ChannelConnectForm properties={[]} onConnected={resource.setData} />}
    </section>
  );
}
