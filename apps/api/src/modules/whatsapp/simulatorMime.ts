// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { documents } from '@adatechnology/meta-whatsapp-module';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { whatsappMediaObjects } from '@/infra/database/schema/whatsappMedia';

// The SDK answers every simulator file as audio/ogg when it copies it in; the type the test contact declared is the real one.
export async function restoreSimulatorMimeType(params: { readonly database: Database; readonly uploadId: string; readonly mimeType: string }): Promise<void> {
  await params.database.update(documents).set({ mimeType: params.mimeType }).where(eq(documents.uploadId, params.uploadId));
  await params.database.update(whatsappMediaObjects).set({ mimeType: params.mimeType }).where(eq(whatsappMediaObjects.key, params.uploadId));
}
