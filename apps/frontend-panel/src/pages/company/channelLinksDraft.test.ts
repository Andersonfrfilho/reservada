// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildLinksDraft, hasLinkChanges, linksOfDraft, unitsToCreate } from './channelLinksDraft';

const units = [{ id: 'north', isPaused: false }, { id: 'south', isPaused: false }, { id: 'paused', isPaused: true }];
const links = [{ packageId: 'north', connectionId: 'one', externalRoomId: '1001' }];

describe('links draft', () => {
  test('a single property is chosen for every unit; with several the owner chooses', () => {
    expect(buildLinksDraft({ units, links, connectionIds: ['one'] })['south']).toEqual({ connectionId: 'one', externalRoomId: '' });
    expect(buildLinksDraft({ units, links, connectionIds: ['one', 'two'] })['south']).toEqual({ connectionId: '', externalRoomId: '' });
  });

  test('choosing only the property is not a link; moving a linked unit to another property is a change', () => {
    const draft = buildLinksDraft({ units, links, connectionIds: ['one', 'two'] });
    expect(hasLinkChanges({ draft, links })).toBe(false);
    expect(hasLinkChanges({ draft: { ...draft, south: { connectionId: 'two', externalRoomId: '' } }, links })).toBe(false);
    const moved = { ...draft, north: { connectionId: 'two', externalRoomId: '1001' } };
    expect(hasLinkChanges({ draft: moved, links })).toBe(true);
    expect(linksOfDraft(moved)).toEqual([{ packageId: 'north', connectionId: 'two', externalRoomId: '1001' }]);
  });

  test('rooms are created only for active units without a room and with a property', () => {
    const draft = buildLinksDraft({ units, links, connectionIds: ['one', 'two'] });
    expect(unitsToCreate({ units, draft, links })).toEqual([]);
    const chosen = { ...draft, south: { connectionId: 'two', externalRoomId: '' }, paused: { connectionId: 'two', externalRoomId: '' } };
    expect(unitsToCreate({ units, draft: chosen, links })).toEqual([{ id: 'south', isPaused: false, connectionId: 'two' }]);
  });
});
