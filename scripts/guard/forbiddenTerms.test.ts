// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadTerms, maskPath, maskTerm, normalizeText, parseTerms, runGuard, scanFiles } from './forbiddenTerms';

const FICTIONAL_TERM = 'empresa-ficticia-xyz';
let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'guard-test-'));
  await mkdir(join(root, 'docs'));
  await writeFile(join(root, 'clean.txt'), 'nada a ver\noutra linha\n');
  await writeFile(join(root, 'leak.txt'), 'primeira\nfalamos da Empresa-Fictícia-XYZ aqui\n');
  await writeFile(join(root, 'binary.bin'), Buffer.from([0, 1, 2, ...Buffer.from(FICTIONAL_TERM)]));
  await writeFile(join(root, `${FICTIONAL_TERM}-logo.txt`), 'sem conteúdo proibido');
  await writeFile(join(root, 'Orçamento-2026.txt'), 'valores');
  await writeFile(join(root, 'docs', 'manual.pdf'), 'x');
});

afterAll(async () => { await rm(root, { recursive: true, force: true }); });

describe('normalization and masking', () => {
  test('ignores case and accents', () => {
    expect(normalizeText('Empresa-Fictícia')).toBe('empresa-ficticia');
  });

  test('parseTerms drops blanks and duplicates', () => {
    expect(parseTerms(`Alpha\n\n  alpha  \nBeta\n`)).toEqual(['alpha', 'beta']);
  });

  test('mask shows two letters at most and never the whole term', () => {
    expect(maskTerm(FICTIONAL_TERM)).toBe('em***');
    expect(maskTerm('ab')).toBe('a***');
  });

  test('maskPath hides the term inside a path, accent-insensitive', () => {
    expect(maskPath('docs/Empresa-Fictícia-XYZ/logo.png', [FICTIONAL_TERM])).toBe('docs/em***/logo.png');
  });
});

describe('scanFiles', () => {
  test('reports content hits by line, filename hits and commercial names, without printing the term', async () => {
    const files = ['clean.txt', 'leak.txt', 'binary.bin', `${FICTIONAL_TERM}-logo.txt`, 'Orçamento-2026.txt', 'docs/manual.pdf'];
    const findings = await scanFiles({ root, files, terms: [FICTIONAL_TERM] });
    const locations = findings.map((finding) => finding.location).sort();
    expect(locations).toEqual(['docs/manual.pdf', 'em***-logo.txt', 'leak.txt:2', 'Orçamento-2026.txt'].sort());
    expect(JSON.stringify(findings).toLowerCase()).not.toContain(FICTIONAL_TERM);
  });

  test('clean files produce no findings', async () => {
    expect(await scanFiles({ root, files: ['clean.txt'], terms: [FICTIONAL_TERM] })).toEqual([]);
  });
});

describe('loadTerms and runGuard', () => {
  test('inline variable wins and is split by newline', async () => {
    const loaded = await loadTerms({ FORBIDDEN_TERMS: `${FICTIONAL_TERM}\nOutro Termo` });
    expect(loaded?.terms).toEqual([FICTIONAL_TERM, 'outro termo']);
  });

  test('reads the file named by FORBIDDEN_TERMS_FILE', async () => {
    const file = join(root, 'terms.txt');
    await writeFile(file, `${FICTIONAL_TERM}\n`);
    expect((await loadTerms({ FORBIDDEN_TERMS_FILE: file }))?.terms).toEqual([FICTIONAL_TERM]);
  });

  test('without a list: exit 0 locally and exit 1 under CI', async () => {
    const missing = { FORBIDDEN_TERMS_FILE: join(root, 'does-not-exist.txt') };
    expect(await runGuard(missing)).toBe(0);
    expect(await runGuard({ ...missing, CI: 'true' })).toBe(1);
  });
});
