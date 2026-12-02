# Segurança — achados e exceções

Achados de segurança do Reservada, com data (regra `security.md` §10). Exceção aceita no CI fica aqui com o motivo e
o que a encerra.

## Exceções da auditoria de dependências

| Desde | Aviso | Severidade | Por que está aceito | O que encerra |
|---|---|---|---|---|
| 2026-12-02 | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) — zod < 4.6.6 pode esgotar memória ao validar coleções grandes com limite | alta | O produto já usa zod 4.6.7; o aviso vem do zod 3.25.76 exigido pelos contratos dos SDKs da casa (`@adatechnology/*-contracts`, `zod@^3`), e o zod 3 não tem versão corrigida. Entrada externa validada por esses contratos passa antes pelo limite de corpo do servidor. | Migrar os contratos dos SDKs para zod 4 (PR na lib, com ok do dono) e tirar `--ignore` de `AUDIT_EXCEPTIONS` no `.github/workflows/ci-deploy.yml`. |
