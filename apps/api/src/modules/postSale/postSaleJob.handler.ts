// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';

import { NoConnectedLineError, type PostSaleService } from './postSale.service';

// The `post_sale` timer: no connected line retries with backoff (and ends `failed`, which alerts the team); anything else is decided by the service.
export function createPostSaleHandler(params: { readonly postSale: Pick<PostSaleService, 'run'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('post_sale job without an owner');
    const suffix = job.idempotencyKey.split(':').slice(2).join(':');
    try {
      await params.postSale.run({ tenantId, reservationId: job.reference.id, suffix });
    } catch (error) {
      if (error instanceof NoConnectedLineError) throw new Error('no connected post-sale line');
      throw error;
    }
  };
}
