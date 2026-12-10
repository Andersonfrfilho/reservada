// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { STAGING_ENVIRONMENT_NAME } from './stagingRefresh.constant';

const requiredText = z.string().min(1);

// Own schema, not the app's: the refresh never boots the app, and it must not accept a production target by accident.
const stagingRefreshEnvironmentSchema = z.object({
  // Injected by Railway: the only trustworthy answer to "which environment is this" (private DNS names repeat across environments).
  RAILWAY_ENVIRONMENT_NAME: z.literal(STAGING_ENVIRONMENT_NAME),
  DATABASE_URL: z.string().url(),
  DEFAULT_TENANT_SLUG: requiredText,
  SOURCE_BACKUP_ENVIRONMENT: requiredText.default('production'),
  BACKUP_ENCRYPTION_KEY: requiredText,
  BACKUP_S3_ENDPOINT: z.string().url(),
  BACKUP_S3_BUCKET: requiredText,
  BACKUP_S3_REGION: requiredText,
  BACKUP_S3_ACCESS_KEY_ID: requiredText,
  BACKUP_S3_SECRET_ACCESS_KEY: requiredText,
  SOURCE_BUCKET_NAME: requiredText,
  SOURCE_BUCKET_ENDPOINT: z.string().url(),
  SOURCE_BUCKET_REGION: requiredText,
  SOURCE_BUCKET_ACCESS_KEY_ID: requiredText,
  SOURCE_BUCKET_SECRET_ACCESS_KEY: requiredText,
  BUCKET_NAME: requiredText,
  BUCKET_ENDPOINT: z.string().url(),
  BUCKET_REGION: requiredText,
  BUCKET_ACCESS_KEY_ID: requiredText,
  BUCKET_SECRET_ACCESS_KEY: requiredText,
}).refine((value) => value.SOURCE_BUCKET_NAME !== value.BUCKET_NAME, {
  path: ['BUCKET_NAME'], message: 'the staging bucket cannot be the production bucket',
});

export type StagingRefreshEnvironment = z.infer<typeof stagingRefreshEnvironmentSchema>;

export class StagingRefreshConfigurationError extends Error {}

// Names only in the error: a value here would be a secret in the log.
export function parseStagingRefreshEnvironment(source: Record<string, string | undefined>): StagingRefreshEnvironment {
  const result = stagingRefreshEnvironmentSchema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
  throw new StagingRefreshConfigurationError(`staging refresh refused: ${problems}`);
}
