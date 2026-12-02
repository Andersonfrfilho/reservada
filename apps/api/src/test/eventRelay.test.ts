// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import { RealtimeHub, REALTIME_EVENT } from '@/infra/http/realtimeHub';
import { sqlClient } from '@/infra/database/connection';
import { createPostgresEventRelay } from '@/infra/realtime/postgresEventRelay';

const waitFor = async (check: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 50 && !check(); attempt += 1) await Bun.sleep(20);
};

describe('live events between processes (api holds the stream, worker runs the bot)', () => {
  it('delivers an event published in one process to the streams of another, once', async () => {
    const workerHub = new RealtimeHub();
    const apiHub = new RealtimeHub();
    workerHub.attachRelay(createPostgresEventRelay({ sql: sqlClient }));
    apiHub.attachRelay(createPostgresEventRelay({ sql: sqlClient }));
    const reader = apiHub.openStream('tenant-relay-test').body!.getReader();
    const received: string[] = [];
    const decoder = new TextDecoder();
    void (async () => {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) return;
        received.push(decoder.decode(chunk.value));
      }
    })();
    await Bun.sleep(200);
    workerHub.publish({ tenantId: 'tenant-relay-test', event: REALTIME_EVENT.CONVERSATION, payload: { conversationId: 'c-1' } });
    await waitFor(() => received.some((text) => text.includes('c-1')));
    expect(received.filter((text) => text.includes('c-1'))).toHaveLength(1);
    await reader.cancel();
  });
});
