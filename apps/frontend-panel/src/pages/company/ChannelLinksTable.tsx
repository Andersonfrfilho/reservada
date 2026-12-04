// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { saveChannelLinks, type ChannelRoom, type ChannelRoomLink } from '@/api/channelConnectionApi';
import { errorMessage } from '@/api/http';
import { Icon } from '@/ui/Icon';
import { SelectMenu, type SelectOption } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

const NO_ROOM = '';
type ChannelLinksTableProps = {
  readonly units: readonly { readonly id: string; readonly name: string }[];
  readonly rooms: readonly ChannelRoom[];
  readonly links: readonly ChannelRoomLink[];
  readonly onSaved: () => void;
};

// Each unit is sold as one room of the account; a room serves one unit. Saving replaces every link at once.
export function ChannelLinksTable({ units, rooms, links, onSaved }: ChannelLinksTableProps): ReactNode {
  const toast = useToast();
  const [draft, setDraft] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries(links.map((link) => [link.packageId, link.externalRoomId])));
  const [isSaving, setIsSaving] = useState(false);
  const taken = new Set(Object.values(draft).filter((room) => room !== NO_ROOM));
  const saved = new Map(links.map((link) => [link.packageId, link.externalRoomId]));
  const isDirty = units.some((unit) => (draft[unit.id] ?? NO_ROOM) !== (saved.get(unit.id) ?? NO_ROOM));

  function optionsFor(unitId: string): SelectOption[] {
    const own = draft[unitId];
    return [
      { id: NO_ROOM, label: 'Não vender nos portais' },
      ...rooms.map((room) => ({ id: room.externalRoomId, label: room.name, description: `Quarto ${room.externalRoomId}`, isDisabled: taken.has(room.externalRoomId) && own !== room.externalRoomId })),
    ];
  }

  async function handleSave(): Promise<void> {
    setIsSaving(true);
    try {
      await saveChannelLinks(units.flatMap((unit) => { const room = draft[unit.id]; return room ? [{ packageId: unit.id, externalRoomId: room }] : []; }));
      toast.success('Ligações salvas. As datas e os preços seguem para os portais em instantes.');
      onSaved();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  if (units.length === 0) return <p className="muted">Cadastre pacotes de hospedagem para ligá-los aos quartos da Beds24.</p>;
  return (
    <div className="channel-links">
      {units.map((unit) => (
        <div key={unit.id} className="channel-link-row">
          <span className="channel-link-unit">{unit.name}</span>
          <SelectMenu id={`channel-room-${unit.id}`} label={`Quarto da Beds24 para ${unit.name}`} options={optionsFor(unit.id)} value={draft[unit.id] ?? NO_ROOM} onChange={(room) => setDraft((current) => ({ ...current, [unit.id]: room }))} />
        </div>
      ))}
      <div className="company-actions">
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving || !isDirty} onClick={() => void handleSave()}><Icon name="check" />{isSaving ? 'Salvando…' : 'Salvar ligações'}</button>
      </div>
    </div>
  );
}
