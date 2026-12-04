// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { $, S3Client } from 'bun';
import { z } from 'zod';

import { isVirtualHostedEndpoint } from '@/infra/storage/s3ObjectStorage';

import { BACKUP_DATABASE_NAME } from './stagingRefresh.constant';
import type { StagingRefreshEnvironment } from './stagingRefreshEnvironment';

// One line per database of a backup cycle, written by deploy/backup/backup.sh.
const manifestLineSchema = z.object({
  stamp: z.string().min(1),
  database: z.string().min(1),
  object: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  lastMigration: z.string(),
});

export type BackupCycle = z.infer<typeof manifestLineSchema>;

export class BackupUnavailableError extends Error {}

function createBackupClient(environment: StagingRefreshEnvironment): S3Client {
  return new S3Client({
    bucket: environment.BACKUP_S3_BUCKET, endpoint: environment.BACKUP_S3_ENDPOINT, region: environment.BACKUP_S3_REGION,
    accessKeyId: environment.BACKUP_S3_ACCESS_KEY_ID, secretAccessKey: environment.BACKUP_S3_SECRET_ACCESS_KEY,
    virtualHostedStyle: isVirtualHostedEndpoint(environment.BACKUP_S3_ENDPOINT),
  });
}

// The newest application line of the manifest, not the newest object: an orphan `.enc` of a cycle that died halfway has no line.
export function latestApplicationCycle(manifest: string): BackupCycle {
  const lines = manifest.split('\n').filter((line) => line.trim() !== '');
  for (const line of lines.reverse()) {
    const parsed = manifestLineSchema.safeParse(JSON.parse(line));
    if (parsed.success && parsed.data.database === BACKUP_DATABASE_NAME) return parsed.data;
  }
  throw new BackupUnavailableError('no application backup in the manifest');
}

// Downloads the cycle, checks its sha256 against the manifest and decrypts it; the encrypted copy is removed right after.
export async function fetchLatestBackup(params: {
  readonly environment: StagingRefreshEnvironment; readonly workDirectory: string;
}): Promise<{ readonly cycle: BackupCycle; readonly dumpPath: string }> {
  const client = createBackupClient(params.environment);
  const manifestKey = `db-backups/${params.environment.SOURCE_BACKUP_ENVIRONMENT}/manifest.jsonl`;
  const manifestFile = client.file(manifestKey);
  if (!(await manifestFile.exists())) throw new BackupUnavailableError('backup manifest not found');
  const cycle = latestApplicationCycle(await manifestFile.text());

  const encryptedBytes = new Uint8Array(await client.file(cycle.object).arrayBuffer());
  const digest = createHash('sha256').update(encryptedBytes).digest('hex');
  if (digest !== cycle.sha256) throw new BackupUnavailableError('backup checksum does not match the manifest');

  const encryptedPath = join(params.workDirectory, 'production.dump.enc');
  const dumpPath = join(params.workDirectory, 'production.dump');
  await Bun.write(encryptedPath, encryptedBytes);
  // Same cipher and key derivation as backup.sh; the key goes by environment, never argv.
  await $`openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass env:BACKUP_ENCRYPTION_KEY -in ${encryptedPath} -out ${dumpPath}`
    .env({ PATH: process.env.PATH, BACKUP_ENCRYPTION_KEY: params.environment.BACKUP_ENCRYPTION_KEY }).quiet();
  await $`rm -f ${encryptedPath}`.quiet();
  return { cycle, dumpPath };
}
