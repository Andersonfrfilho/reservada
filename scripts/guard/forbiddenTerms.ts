// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type Finding = { readonly location: string; readonly reason: string };

type ScanParams = { readonly root: string; readonly files: readonly string[]; readonly terms: readonly string[] };
type LoadedTerms = { readonly terms: readonly string[]; readonly source: string };

const DEFAULT_TERMS_FILE = join(homedir(), '.config', 'reservada', 'forbidden-terms.txt');
const COMMERCIAL_BASENAME = /^(orcamento|proposta|contrato)/;
const COMMERCIAL_DOCS_PDF = /^docs\/.*\.pdf$/;
const BINARY_SNIFF_BYTES = 8000;
const MASK_VISIBLE_LETTERS = 2;

export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function parseTerms(raw: string): readonly string[] {
  const normalized = raw.split('\n').map((line) => normalizeText(line.trim())).filter((line) => line !== '');
  return [...new Set(normalized)];
}

export function maskTerm(term: string): string {
  const visible = Math.min(MASK_VISIBLE_LETTERS, Math.floor(term.length / 2));
  return `${term.slice(0, visible)}***`;
}

function isBinary(content: Buffer): boolean {
  return content.subarray(0, BINARY_SNIFF_BYTES).includes(0);
}

// Replaces every term occurrence in a path by its mask; the path itself would otherwise leak the term.
export function maskPath(path: string, terms: readonly string[]): string {
  const characters = [...path];
  const normalizedParts = characters.map((character) => normalizeText(character));
  const normalized = normalizedParts.join('');
  const startOfCharacter: number[] = [];
  normalizedParts.forEach((part, index) => { for (let offset = 0; offset < part.length; offset += 1) startOfCharacter.push(index); });
  const masked = [...characters];
  for (const term of terms) {
    for (let from = normalized.indexOf(term); from !== -1; from = normalized.indexOf(term, from + term.length)) {
      const first = startOfCharacter[from] ?? 0;
      const last = startOfCharacter[from + term.length - 1] ?? first;
      for (let index = first; index <= last; index += 1) masked[index] = index === first ? maskTerm(term) : '';
    }
  }
  return masked.join('');
}

function findCommercialName(file: string): Finding | undefined {
  const basename = normalizeText(file.split('/').at(-1) ?? file);
  const isCommercial = COMMERCIAL_BASENAME.test(basename) || COMMERCIAL_DOCS_PDF.test(normalizeText(file));
  return isCommercial ? { location: file, reason: 'nome de arquivo comercial' } : undefined;
}

function findInContent(file: string, content: string, terms: readonly string[]): readonly Finding[] {
  const findings: Finding[] = [];
  content.split('\n').forEach((line, index) => {
    const normalizedLine = normalizeText(line);
    for (const term of terms) {
      if (normalizedLine.includes(term)) findings.push({ location: `${file}:${index + 1}`, reason: `termo ${maskTerm(term)}` });
    }
  });
  return findings;
}

async function scanFile(root: string, file: string, terms: readonly string[]): Promise<readonly Finding[]> {
  const findings: Finding[] = [];
  const normalizedPath = normalizeText(file);
  if (terms.some((term) => normalizedPath.includes(term))) {
    findings.push({ location: maskPath(file, terms), reason: 'termo no nome do arquivo' });
  }
  const commercial = findCommercialName(file);
  if (commercial !== undefined) findings.push(commercial);
  const content = await readFile(join(root, file)).catch(() => undefined);
  if (content === undefined) return findings;
  if (isBinary(content)) return findings;
  return [...findings, ...findInContent(file, content.toString('utf8'), terms)];
}

export async function scanFiles({ root, files, terms }: ScanParams): Promise<readonly Finding[]> {
  const perFile = await Promise.all(files.map((file) => scanFile(root, file, terms)));
  return perFile.flat();
}

export async function loadTerms(environment: Record<string, string | undefined>): Promise<LoadedTerms | undefined> {
  const inline = environment['FORBIDDEN_TERMS'];
  if (inline !== undefined && inline.trim() !== '') return { terms: parseTerms(inline), source: 'FORBIDDEN_TERMS' };
  const filePath = environment['FORBIDDEN_TERMS_FILE'] ?? DEFAULT_TERMS_FILE;
  const raw = await readFile(filePath, 'utf8').catch(() => undefined);
  if (raw === undefined) return undefined;
  const terms = parseTerms(raw);
  return terms.length === 0 ? undefined : { terms, source: 'arquivo de termos' };
}

async function listTrackedFiles(root: string): Promise<readonly string[]> {
  const process = Bun.spawn(['git', 'ls-files', '-z'], { cwd: root, stdout: 'pipe' });
  const output = await new Response(process.stdout).text();
  return output.split('\0').filter((file) => file !== '');
}

async function findRepositoryRoot(): Promise<string> {
  const process = Bun.spawn(['git', 'rev-parse', '--show-toplevel'], { stdout: 'pipe' });
  return (await new Response(process.stdout).text()).trim();
}

export async function runGuard(environment: Record<string, string | undefined>): Promise<number> {
  const loaded = await loadTerms(environment);
  if (loaded === undefined) {
    const isCi = environment['CI'] === 'true';
    console.error(`guard: lista de termos proibidos não configurada (FORBIDDEN_TERMS_FILE ou FORBIDDEN_TERMS)${isCi ? ' — falha em CI' : ' — varredura de termos ignorada'}`);
    return isCi ? 1 : 0;
  }
  const root = await findRepositoryRoot();
  const findings = await scanFiles({ root, files: await listTrackedFiles(root), terms: loaded.terms });
  for (const finding of findings) console.error(`${finding.location}: ${finding.reason}`);
  console.error(`guard: ${findings.length} ocorrência(s); ${loaded.terms.length} termo(s) (${loaded.source})`);
  return findings.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exit(await runGuard(process.env));
