// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { removeChannelConnection, testChannelConnection, type ChannelConnection, type ChannelProperty } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { useConfirm } from '@/ui/ConfirmProvider';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

import { ChannelStatusCard } from './ChannelStatusCard';
import { CHANNEL_TEST_MESSAGE } from './channelLabels';

type ChannelPropertyCardProps = {
  readonly property: ChannelProperty;
  readonly packageNames: ReadonlyMap<string, string>;
  // Names of the units sold in this property: a number alone does not tell the owner which one it is. Left out with a single property.
  readonly linkedUnits?: readonly string[];
  readonly onRemoved: (connection: ChannelConnection) => void;
};

// One property and what is done to it alone: test and disconnect.
export function ChannelPropertyCard({ property, packageNames, linkedUnits, onRemoved }: ChannelPropertyCardProps): ReactNode {
  const toast = useToast();
  const confirm = useConfirm();
  const [isBusy, setIsBusy] = useState(false);

  async function handleTest(): Promise<void> {
    setIsBusy(true);
    try {
      const outcome = await testChannelConnection(property.id);
      const description = CHANNEL_TEST_MESSAGE[outcome.status];
      if (description.isOk) toast.success(description.message(outcome.roomCount));
      else toast.error(description.message(outcome.roomCount));
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRemove(): Promise<void> {
    const isConfirmed = await confirm({
      title: `Desconectar a propriedade ${property.propertyId}?`,
      message: 'O acesso e o segredo desta propriedade serão apagados e as ligações com os quartos dela também. Os portais deixam de receber datas e preços daqui para esses quartos; reservas que já entraram na agenda continuam.',
      confirmLabel: 'Desconectar', isDestructive: true,
    });
    if (!isConfirmed) return;
    setIsBusy(true);
    try {
      onRemoved(await removeChannelConnection(property.id));
      toast.success(`Propriedade ${property.propertyId} desconectada.`);
    } catch (caught) {
      toast.error(errorMessage(caught));
      setIsBusy(false);
    }
  }

  return (
    <li className="channel-property">
      <ChannelStatusCard connection={property} packageNames={packageNames} />
      {linkedUnits ? <p className="muted channel-property-units">{linkedUnits.length > 0 ? `Unidades: ${linkedUnits.join(', ')}` : 'Nenhuma unidade ligada ainda.'}</p> : null}
      <div className="channel-actions">
        <button type="button" className="btn btn-secondary btn-small" aria-label={`Testar conexão da propriedade ${property.propertyId}`} disabled={isBusy} onClick={() => void handleTest()}><Icon name="check" />Testar conexão</button>
        <button type="button" className="btn btn-danger btn-small" aria-label={`Desconectar a propriedade ${property.propertyId}`} disabled={isBusy} onClick={() => void handleRemove()}><Icon name="trash" />Desconectar</button>
      </div>
    </li>
  );
}
