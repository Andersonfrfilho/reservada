// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/seedEmailTemplates.ts [--update] [--yes]   (or: make mail-templates [UPDATE=1] [CONFIRM=1])
// Reads the versioned e-mail models in src/modules/mail/templates and saves them in the notification module, per company.
// Idempotent: without --update only models that do not exist yet are created, and an edited model is never overwritten.
// --update saves a NEW version from the file over models edited in the panel (history kept); it changes data, so it needs --yes.
import { createReservadaNotificationModule } from '@/modules/notification/notificationModule';
import { buildCouponMailDefinition } from '@/modules/campaigns/couponMail';
import { buildMailTemplateDefinitions } from '@/modules/mail/mailTemplateDefinitions';
import { MAIL_CHANNEL } from '@/modules/mail/mail.constant';
import { environment } from '@/config/environment';
import { tenants } from '@/infra/database/schema';

import { closeDatabase, database } from './connection';
import { listPendingMigrations, maskDatabaseTarget } from './importGuard';

const write = (line: string): void => void process.stdout.write(`${line}\n`);

async function main(): Promise<number> {
  const isUpdate = process.argv.includes('--update');
  write(`Destino: ${maskDatabaseTarget(environment.DATABASE_URL)}`);
  if ((await listPendingMigrations(database)).length > 0) {
    write('O banco de destino não tem as migrations aplicadas: rode make db-migrate nele antes.');
    return 2;
  }
  if (isUpdate && !process.argv.includes('--yes')) {
    write('--update grava versões novas por cima do que foi editado no painel: confirme com CONFIRM=1.');
    return 2;
  }
  const notification = createReservadaNotificationModule({ database, environment });
  const keys = new Set([...buildMailTemplateDefinitions(), buildCouponMailDefinition()].map((definition) => definition.key));
  for (const tenant of await database.select({ id: tenants.id, slug: tenants.slug }).from(tenants)) {
    const created = await notification.useCases.ensureTemplateDefinitions.execute({ companyId: tenant.id });
    const items = await notification.useCases.listTemplateEditorItems.execute({ companyId: tenant.id });
    const outdated = isUpdate ? items.filter((item) => keys.has(item.key) && item.channel === MAIL_CHANNEL && item.isCustomized) : [];
    for (const item of outdated) {
      const current = item.current;
      if (current) await notification.useCases.restoreTemplateDefault.execute({ companyId: tenant.id, id: current.id });
    }
    write(`${tenant.slug}: ${created.length} modelo(s) criado(s), ${outdated.length} atualizado(s) pelo arquivo.`);
  }
  return 0;
}

const exitCode = await main().finally(() => closeDatabase());
process.exit(exitCode);
