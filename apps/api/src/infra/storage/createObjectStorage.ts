// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { environment, type Environment } from '@/config/environment';

import { LocalDirectoryObjectStorage } from './localDirectoryObjectStorage';
import { MemoryObjectStorage } from './memoryObjectStorage';
import type { ObjectStorage } from './objectStorage.port';
import { S3ObjectStorage } from './s3ObjectStorage';

type StorageEnvironment = Pick<Environment, 'NODE_ENV' | 'BUCKET_NAME' | 'BUCKET_ENDPOINT' | 'BUCKET_REGION' | 'BUCKET_ACCESS_KEY_ID' | 'BUCKET_SECRET_ACCESS_KEY'>;

const LOCAL_DIRECTORY_NAME = 'reservada-local-bucket';

// Bucket variables all present -> S3 (any NODE_ENV, so staging checks can use a real bucket). Otherwise: production never starts
// (environment.ts refuses it); test keeps objects in memory; development writes files under the temp directory.
export function createObjectStorage(source: StorageEnvironment): ObjectStorage {
  const { BUCKET_NAME: bucket, BUCKET_ENDPOINT: endpoint, BUCKET_REGION: region, BUCKET_ACCESS_KEY_ID: accessKeyId, BUCKET_SECRET_ACCESS_KEY: secretAccessKey } = source;
  if (bucket && endpoint && region && accessKeyId && secretAccessKey) return new S3ObjectStorage({ bucket, endpoint, region, accessKeyId, secretAccessKey });
  if (source.NODE_ENV === 'production') throw new Error('Bucket variables are required in production');
  if (source.NODE_ENV === 'test') return new MemoryObjectStorage();
  return new LocalDirectoryObjectStorage(join(tmpdir(), LOCAL_DIRECTORY_NAME));
}

let sharedStorage: ObjectStorage | undefined;

// One storage per process, built from the validated environment; stores take it as a default argument so tests can inject their own.
export function getObjectStorage(): ObjectStorage {
  sharedStorage ??= createObjectStorage(environment);
  return sharedStorage;
}
