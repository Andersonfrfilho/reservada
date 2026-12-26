// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelRoomLink } from '@/api/channelConnectionApi';

// What the owner is choosing for one unit: the property first, then a room of it. An empty value is "not chosen".
export type UnitChoice = { readonly connectionId: string; readonly externalRoomId: string };
export type LinksDraft = Readonly<Record<string, UnitChoice>>;
type Unit = { readonly id: string; readonly isPaused: boolean };

export const NOT_CHOSEN = '';
// Rooms of different properties never mix, even if two of them had the same number.
export const roomKey = (choice: UnitChoice): string => `${choice.connectionId}:${choice.externalRoomId}`;

// With a single property there is nothing to choose: every unit starts in it.
export function buildLinksDraft(params: { readonly units: readonly Unit[]; readonly links: readonly ChannelRoomLink[]; readonly connectionIds: readonly string[] }): LinksDraft {
  const fallback = params.connectionIds.length === 1 ? params.connectionIds[0] ?? NOT_CHOSEN : NOT_CHOSEN;
  return Object.fromEntries(params.units.map((unit) => {
    const link = params.links.find((candidate) => candidate.packageId === unit.id);
    return [unit.id, { connectionId: link?.connectionId ?? fallback, externalRoomId: link?.externalRoomId ?? NOT_CHOSEN }];
  }));
}

export function linksOfDraft(draft: LinksDraft): ChannelRoomLink[] {
  return Object.entries(draft).filter(([, choice]) => choice.connectionId !== NOT_CHOSEN && choice.externalRoomId !== NOT_CHOSEN).map(([packageId, choice]) => ({ packageId, ...choice }));
}

export function hasLinkChanges(params: { readonly draft: LinksDraft; readonly links: readonly ChannelRoomLink[] }): boolean {
  const saved = new Map(params.links.map((link) => [link.packageId, roomKey(link)]));
  const chosen = new Map(linksOfDraft(params.draft).map((link) => [link.packageId, roomKey(link)]));
  return Object.keys(params.draft).some((packageId) => saved.get(packageId) !== chosen.get(packageId));
}

// Active units with a property and no room, saved or chosen: the ones "Criar quartos na Beds24" serves.
export function unitsToCreate<TUnit extends Unit>(params: { readonly units: readonly TUnit[]; readonly draft: LinksDraft; readonly links: readonly ChannelRoomLink[] }): (TUnit & { readonly connectionId: string })[] {
  const linked = new Set(params.links.map((link) => link.packageId));
  return params.units.flatMap((unit) => {
    const choice = params.draft[unit.id];
    return !unit.isPaused && !linked.has(unit.id) && choice && choice.connectionId !== NOT_CHOSEN && choice.externalRoomId === NOT_CHOSEN ? [{ ...unit, connectionId: choice.connectionId }] : [];
  });
}
