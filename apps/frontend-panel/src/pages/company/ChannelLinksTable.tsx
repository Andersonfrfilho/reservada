// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveChannelLinks, type ChannelConnection, type ChannelProperty, type ChannelRoom, type ChannelRoomLink } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { Icon } from '@/ui/Icon';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import { NOT_CHOSEN, buildLinksDraft, hasLinkChanges, linksOfDraft, roomKey, unitsToCreate, type UnitChoice } from './channelLinksDraft';

type Unit = { readonly id: string; readonly name: string; readonly isPaused: boolean };
type ChannelLinksTableProps = {
  readonly units: readonly Unit[];
  readonly properties: readonly ChannelProperty[];
  readonly rooms: readonly ChannelRoom[];
  readonly links: readonly ChannelRoomLink[];
  readonly isBusy: boolean;
  readonly onSaved: (connection: ChannelConnection) => void;
  readonly onCreateRooms: (units: readonly (Unit & { readonly connectionId: string })[]) => void;
};

// Each unit is sold as one room of one property; a room serves one unit. Saving replaces every link at once.
export function ChannelLinksTable({ units, properties, rooms, links, isBusy, onSaved, onCreateRooms }: ChannelLinksTableProps): ReactNode {
  const toast = useToast();
  const [draft, setDraft] = useState(() => buildLinksDraft({ units, links, connectionIds: properties.map((property) => property.id) }));
  const [isSaving, setIsSaving] = useState(false);
  const hasSeveral = properties.length > 1;
  const taken = new Set(linksOfDraft(draft).map(roomKey));
  const isDirty = hasLinkChanges({ draft, links });
  const linkedUnits = new Set(links.map((link) => link.packageId));
  const hasUnitWithoutRoom = units.some((unit) => !unit.isPaused && !linkedUnits.has(unit.id));
  const pending = unitsToCreate({ units, draft, links });

  const choiceOf = (unitId: string): UnitChoice => draft[unitId] ?? { connectionId: NOT_CHOSEN, externalRoomId: NOT_CHOSEN };
  const choose = (unitId: string, choice: UnitChoice): void => setDraft((current) => ({ ...current, [unitId]: choice }));

  function roomOptions(choice: UnitChoice): SelectOption[] {
    const own = rooms.filter((room) => room.connectionId === choice.connectionId);
    // The property did not answer, or the room was deleted there: the link stays visible instead of looking like "not sold".
    const isUnlisted = choice.externalRoomId !== NOT_CHOSEN && !own.some((room) => room.externalRoomId === choice.externalRoomId);
    return [
      { id: NOT_CHOSEN, label: hasSeveral ? 'Sem quarto (não vende)' : 'Não vender nos portais' },
      ...(isUnlisted ? [{ id: choice.externalRoomId, label: `Quarto ${choice.externalRoomId}`, description: 'Não apareceu na lista da Beds24' }] : []),
      ...own.map((room) => ({
        id: room.externalRoomId, label: room.name, description: `Quarto ${room.externalRoomId}`,
        isDisabled: room.externalRoomId !== choice.externalRoomId && taken.has(roomKey(room)),
      })),
    ];
  }

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      const connection = await saveChannelLinks(linksOfDraft(draft));
      toast.success('Ligações salvas. As datas e os preços seguem para os portais em instantes.');
      onSaved(connection);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  if (units.length === 0) return <p className="muted">Cadastre pacotes de hospedagem para ligá-los aos quartos da Beds24.</p>;
  return (
    <div className="channel-links">
      {units.map((unit) => {
        const choice = choiceOf(unit.id);
        return (
          <div key={unit.id} className={hasSeveral ? 'channel-link-row has-property' : 'channel-link-row'}>
            <span className="channel-link-unit">{unit.name}</span>
            {hasSeveral ? (
              <SelectMenu id={`channel-property-${unit.id}`} label={`Propriedade da Beds24 para ${unit.name}`} value={choice.connectionId}
                options={[{ id: NOT_CHOSEN, label: 'Não vender nos portais' }, ...properties.map((property) => ({ id: property.id, label: `Propriedade ${property.propertyId}` }))]}
                onChange={(connectionId) => { if (connectionId !== choice.connectionId) choose(unit.id, { connectionId, externalRoomId: NOT_CHOSEN }); }} />
            ) : null}
            {choice.connectionId !== NOT_CHOSEN ? <SelectMenu id={`channel-room-${unit.id}`} label={`Quarto da Beds24 para ${unit.name}`} options={roomOptions(choice)} value={choice.externalRoomId} onChange={(externalRoomId) => choose(unit.id, { ...choice, externalRoomId })} /> : null}
          </div>
        );
      })}
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || isBusy || !isDirty} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar ligações'}</button>
      </div>
      {hasUnitWithoutRoom ? <div className="channel-actions">
        <button type="button" className="btn btn-secondary btn-small" aria-busy={isBusy} disabled={isBusy || isSaving || isDirty || pending.length === 0} onClick={() => onCreateRooms(pending)}><Icon name="plus" />Criar quartos na Beds24 ({pending.length})</button>
        <span className="muted">{isDirty ? 'Salve as ligações antes de criar quartos.' : hasSeveral ? 'Cria e liga um quarto, na propriedade escolhida acima, para cada unidade ativa que está sem quarto.' : 'Cria e liga um quarto para cada unidade de hospedagem ativa que ainda não tem quarto.'}</span>
      </div> : null}
    </div>
  );
}
