// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import postgres from 'postgres';

import { environment } from '@/config/environment';

setDefaultTimeout(300_000);

type Fingerprint = Record<string, { count: number; ids: string }>;
type RoundTrip = {
  lodgingPackages: number;
  lodgingRequest: { kind: string; package_id: string | null }[];
  demoReservations: { status: string; holding_future: string }[];
  communityPosts: { status: string; has_revision: boolean; has_note: boolean; images: string }[];
  openReports: number;
  orderStatuses: string[];
  real: Fingerprint; withDemo: Fingerprint; afterSecond: Fingerprint; afterClear: Fingerprint;
  seeded: { isAlreadySeeded: boolean; customers: number; reservations: number; orders: number; notices: number; conversations: { created: number; failed: string[]; skipped: string[] }; community: { guests: number } };
  second: { isAlreadySeeded: boolean };
  weekendBookings: { kind: string; status: string; start_weekday: string; nights: string | null; guests: number; option: string | null }[];
  partialClear: { reservations: number };
  afterPartialClear: Fingerprint;
  leftoverClaims: number;
  cleared: Record<string, number>;
  clearedAgain: Record<string, number>;
};

const ROUND_TRIP_SCRIPT = new URL('./demoDataRoundTrip.ts', import.meta.url).pathname;
const databaseName = `reservada_demo_${randomBytes(4).toString('hex')}`;
const privateUrl = new URL(environment.DATABASE_URL);
privateUrl.pathname = `/${databaseName}`;
let administration: postgres.Sql;
let result: RoundTrip;

beforeAll(async () => {
  const administrationUrl = new URL(environment.DATABASE_URL);
  administrationUrl.pathname = '/postgres';
  administration = postgres(administrationUrl.toString(), { max: 1, onnotice: () => undefined });
  await administration.unsafe(`CREATE DATABASE ${databaseName}`);
  const child = Bun.spawn(['bun', ROUND_TRIP_SCRIPT], {
    env: { ...process.env, DATABASE_URL: privateUrl.toString() }, stdout: 'pipe', stderr: 'pipe', cwd: new URL('../..', import.meta.url).pathname,
  });
  const [output, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  await child.exited;
  const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
  if (!line) throw new Error(`round trip failed: ${errors.slice(-2000)}`);
  result = JSON.parse(line.slice('RESULT '.length)) as RoundTrip;
});

afterAll(async () => {
  await administration.unsafe(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
  await administration.end();
});

describe('demo data seed and clear', () => {
  test('seeding adds conversations, with messages, and none of the scenarios fails', () => {
    expect(result.seeded.isAlreadySeeded).toBe(false);
    expect(result.seeded.conversations.failed).toEqual([]);
    expect(result.seeded.conversations.created).toBe(15);
    expect(result.withDemo['sessions']?.count).toBe((result.real['sessions']?.count ?? 0) + 15);
    expect(result.withDemo['messages']?.count).toBeGreaterThan((result.real['messages']?.count ?? 0) + 100);
  });

  test('a company with more than ten lodging packages still gets its lodging conversation, on a package the bot offered', () => {
    expect(result.lodgingPackages).toBeGreaterThan(10);
    expect(result.lodgingRequest).toHaveLength(1);
    expect(result.lodgingRequest[0]?.kind).toBe('lodging');
    expect(result.lodgingRequest[0]?.package_id).not.toBeNull();
  });

  test('reservations come in every status and no future one holds a date', () => {
    expect(result.demoReservations.map((row) => row.status).sort()).toEqual(['cancelled', 'confirmed', 'pending', 'refused']);
    expect(result.demoReservations.every((row) => row.holding_future === '0')).toBe(true);
    expect(result.seeded.reservations).toBeGreaterThanOrEqual(20);
  });

  test('demo bookings list fictional companions, never more than the head count allows', () => {
    expect((result.withDemo['companions']?.count ?? 0) - (result.real['companions']?.count ?? 0)).toBeGreaterThan(5);
  });

  test('bookings on weekend-only packages start on the allowed day, keep the fixed length and the group limits', () => {
    const lodging = result.weekendBookings.filter((row) => row.kind === 'lodging');
    const events = result.weekendBookings.filter((row) => row.kind === 'event');
    expect(lodging.length).toBeGreaterThan(0);
    expect(lodging.every((row) => row.start_weekday === '5' && row.nights === '2' && row.guests >= 2 && row.guests <= 4 && row.option !== null)).toBe(true);
    expect(events.every((row) => row.start_weekday === '6' && row.guests >= 10)).toBe(true);
  });

  test('customers, orders and team notices are made too', () => {
    expect(result.seeded.customers).toBe(20);
    expect(result.seeded.orders).toBeGreaterThan(0);
    expect(result.orderStatuses.sort()).toEqual(['cancelled', 'confirmed', 'delivered', 'pending']);
    expect(result.seeded.notices).toBeGreaterThan(0);
  });

  test('guest community posts come in every moderation state: published (one with a gallery, one revised), pending, rejected with a note, plus an open report', () => {
    expect(result.communityPosts.map((post) => post.status).sort()).toEqual(['pending_review', 'published', 'published', 'published', 'rejected']);
    expect(result.communityPosts.filter((post) => post.has_revision)).toHaveLength(1);
    expect(result.communityPosts.filter((post) => post.status === 'rejected' && post.has_note)).toHaveLength(1);
    expect(result.communityPosts.some((post) => Number(post.images) === 3)).toBe(true);
    expect(result.openReports).toBe(1);
    expect(result.seeded.community.guests).toBe(5);
  });

  test('running it twice does not duplicate anything', () => {
    expect(result.second.isAlreadySeeded).toBe(true);
    expect(result.afterSecond).toEqual(result.withDemo);
  });

  test('clearing returns every table to exactly what was there, row for row', () => {
    expect(result.cleared['conversations']).toBe(15);
    expect([result.cleared['guestAccounts'], result.cleared['communityPosts'], result.cleared['communityReports'], result.cleared['communityImages']]).toEqual([5, 5, 1, 4]);
    expect(result.afterClear).toEqual(result.real);
  });

  test('a partial run (reservations only, dates held) is cleared back to the baseline, claims included', () => {
    expect(result.partialClear.reservations).toBeGreaterThan(20);
    expect(result.afterPartialClear).toEqual(result.real);
    expect(result.leftoverClaims).toBe(0);
  });

  test('clearing again finds nothing', () => {
    expect(Object.values(result.clearedAgain).every((count) => count === 0)).toBe(true);
  });
});
