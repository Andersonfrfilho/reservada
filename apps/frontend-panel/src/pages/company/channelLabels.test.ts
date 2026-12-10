// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeRoomCreation } from './channelLabels';

describe('describeRoomCreation', () => {
  test('created and linked by name', () => {
    expect(describeRoomCreation({ createdCount: 2, linkedExistingCount: 1, unmatchedPackageIds: [] })).toEqual({ isOk: true, message: '2 quartos criados e ligados e 1 quarto que já existia ligado pelo nome. As datas e os preços seguem em cerca de 1 minuto.' });
  });

  test('nothing to do', () => {
    expect(describeRoomCreation({ createdCount: 0, linkedExistingCount: 0, unmatchedPackageIds: [] }).message).toBe('Todas as unidades de hospedagem já têm quarto na Beds24.');
  });

  test('a unit left without a room is an error toast', () => {
    expect(describeRoomCreation({ createdCount: 1, linkedExistingCount: 0, unmatchedPackageIds: ['a'] })).toEqual({ isOk: false, message: '1 quarto criado e ligado. 1 unidade ficou sem quarto: escolha o quarto na lista.' });
  });
});
