// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { S3Client } from 'bun';
import type { Sql } from 'postgres';

import { isVirtualHostedEndpoint } from '@/infra/storage/s3ObjectStorage';

import { OBJECT_KEY_QUERIES } from './stagingRefresh.constant';
import type { StagingRefreshEnvironment } from './stagingRefreshEnvironment';

const COPY_CONCURRENCY = 8;

export type BucketMirrorReport = { readonly referenced: number; readonly copied: number; readonly alreadyThere: number; readonly missingAtSource: number };

type BucketSettings = { readonly bucket: string; readonly endpoint: string; readonly region: string; readonly accessKeyId: string; readonly secretAccessKey: string };

function createClient(settings: BucketSettings): S3Client {
  return new S3Client({ ...settings, virtualHostedStyle: isVirtualHostedEndpoint(settings.endpoint) });
}

// Only what the clean copy still points to: conversation media, receipts and invoices were dropped with their rows.
export async function referencedObjectKeys(sql: Sql): Promise<readonly string[]> {
  const results = await Promise.all(OBJECT_KEY_QUERIES.map((query) => sql.unsafe<{ key: string }[]>(query)));
  return [...new Set(results.flat().map((row) => row.key))];
}

async function copyOne(params: { readonly key: string; readonly source: S3Client; readonly target: S3Client }): Promise<'copied' | 'already-there' | 'missing'> {
  if (await params.target.file(params.key).exists()) return 'already-there';
  const sourceFile = params.source.file(params.key);
  if (!(await sourceFile.exists())) return 'missing';
  const stat = await sourceFile.stat();
  await params.target.write(params.key, await sourceFile.arrayBuffer(), { type: stat.type });
  return 'copied';
}

// Same keys in the staging bucket, so every row keeps pointing at its file; production's bucket is only read.
export async function mirrorReferencedObjects(params: { readonly staging: Sql; readonly environment: StagingRefreshEnvironment }): Promise<BucketMirrorReport> {
  const environment = params.environment;
  const source = createClient({
    bucket: environment.SOURCE_BUCKET_NAME, endpoint: environment.SOURCE_BUCKET_ENDPOINT, region: environment.SOURCE_BUCKET_REGION,
    accessKeyId: environment.SOURCE_BUCKET_ACCESS_KEY_ID, secretAccessKey: environment.SOURCE_BUCKET_SECRET_ACCESS_KEY,
  });
  const target = createClient({
    bucket: environment.BUCKET_NAME, endpoint: environment.BUCKET_ENDPOINT, region: environment.BUCKET_REGION,
    accessKeyId: environment.BUCKET_ACCESS_KEY_ID, secretAccessKey: environment.BUCKET_SECRET_ACCESS_KEY,
  });
  const keys = await referencedObjectKeys(params.staging);
  const outcomes: string[] = [];
  for (let start = 0; start < keys.length; start += COPY_CONCURRENCY) {
    const batch = keys.slice(start, start + COPY_CONCURRENCY);
    outcomes.push(...(await Promise.all(batch.map((key) => copyOne({ key, source, target })))));
  }
  const count = (outcome: string): number => outcomes.filter((value) => value === outcome).length;
  return { referenced: keys.length, copied: count('copied'), alreadyThere: count('already-there'), missingAtSource: count('missing') };
}
