// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelRoom } from '@adatechnology/scheduling-contracts';

import { ROOM_NAME_MAXIMUM_LENGTH } from './beds24RoomCreator';
import type { ChannelConnectionSummary, ChannelPropertyFailure, ChannelRoomPair } from './channelConnection.types';

export type ChannelRoomCreationOutcome = {
  // Rooms created in Beds24 and linked now.
  readonly createdCount: number;
  // Units linked to a free Beds24 room that already had their name (nothing created for them).
  readonly linkedExistingCount: number;
  readonly alreadyLinkedCount: number;
  // Created but not found afterwards by name (rare: Beds24 renamed it); the owner links them by hand.
  readonly unmatchedPackageIds: readonly string[];
  // Properties Beds24 refused while the others went through.
  readonly failures: readonly ChannelPropertyFailure[];
  readonly summary: ChannelConnectionSummary;
};

// Result of sending the room texts: how many rooms got them and how many lodging units have no room linked yet.
export type ChannelRoomContentOutcome = { readonly sentCount: number; readonly skippedCount: number; readonly failures: readonly ChannelPropertyFailure[] };

function nameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

// Pure: which units get a free room of the same name, which need a new room, within one property. A room or unit already linked is never touched.
export function planRoomCreation<TUnit extends { readonly id: string; readonly name: string }>(params: {
  readonly units: readonly TUnit[]; readonly rooms: readonly ChannelRoom[]; readonly links: readonly ChannelRoomPair[];
}): { readonly toLink: ChannelRoomPair[]; readonly toCreate: TUnit[]; readonly alreadyLinkedCount: number } {
  const linkedUnits = new Set(params.links.map((link) => link.packageId));
  const takenRooms = new Set(params.links.map((link) => link.externalRoomId));
  const freeRooms = params.rooms.filter((room) => !takenRooms.has(room.externalRoomId));
  const toLink: ChannelRoomPair[] = [];
  const toCreate: TUnit[] = [];
  let alreadyLinkedCount = 0;
  for (const unit of params.units) {
    if (linkedUnits.has(unit.id)) { alreadyLinkedCount += 1; continue; }
    const index = freeRooms.findIndex((room) => nameKey(room.name) === nameKey(unit.name.slice(0, ROOM_NAME_MAXIMUM_LENGTH)) || nameKey(room.name) === nameKey(unit.name));
    if (index >= 0) {
      const [room] = freeRooms.splice(index, 1);
      if (room) toLink.push({ packageId: unit.id, externalRoomId: room.externalRoomId });
    } else {
      toCreate.push(unit);
    }
  }
  return { toLink, toCreate, alreadyLinkedCount };
}
