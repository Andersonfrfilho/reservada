// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/storage/migrateMediaToBucket.ts [--clear-bytes] [--yes]   (or: make media-to-bucket [CLEAR_BYTES=1] [CONFIRM=1])
// Copies every legacy bytea file (product_images, whatsapp_media_objects) to the bucket, verifies sha256, then sets object_key.
// --clear-bytes (a separate run, after the copy) nulls the bytea of rows whose bucket copy is verified again. Writing needs --yes. Prints counts only.
import { environment } from '@/config/environment';
import { closeDatabase, database } from '@/infra/database/connection';
import { listPendingMigrations, maskDatabaseTarget } from '@/infra/database/importGuard';

import { createObjectStorage } from './createObjectStorage';
import { migrateMediaToBucket, type TableReport } from './mediaToBucket';

const write = (line: string): void => void process.stdout.write(`${line}\n`);
const formatReport = (name: string, report: TableReport): string =>
  `  ${name}: copiados ${report.copied}, já estavam no bucket ${report.alreadyCopied}, bytea limpo ${report.cleared}, falhas ${report.failed}`;

async function main(): Promise<number> {
  const storage = createObjectStorage(environment);
  const shouldClearBytes = process.argv.includes('--clear-bytes');
  write(`Banco: ${maskDatabaseTarget(environment.DATABASE_URL)} · destino dos arquivos: ${storage.describe()}`);
  const pending = await listPendingMigrations(database);
  if (pending.length > 0) {
    write(`O banco não tem as migrations aplicadas (${pending.length} pendente(s)): rode make db-migrate nele antes.`);
    return 2;
  }
  if (!process.argv.includes('--yes')) {
    write('Nada foi gravado. Confira o banco e o destino acima e repita com CONFIRM=1 (make) ou --yes (script).');
    return 2;
  }
  try {
    const report = await migrateMediaToBucket({ database, storage, shouldClearBytes });
    write(shouldClearBytes ? 'Cópia verificada e limpeza dos bytea concluídas:' : 'Cópia verificada concluída (bytea mantido; limpe numa segunda execução com --clear-bytes):');
    write(formatReport('product_images', report.productImages));
    write(formatReport('whatsapp_media_objects', report.whatsappMedia));
    return report.productImages.failed + report.whatsappMedia.failed > 0 ? 1 : 0;
  } finally {
    await closeDatabase();
  }
}

process.exitCode = await main();
