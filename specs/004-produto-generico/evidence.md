# Evidência — Spec 004

## T1.1 (a6c8df8)
- typecheck ok; test 170 pass; build ok; e2e 62/62. Nota: e2e falhou 2x no passo "c" (cartão da reserva após o link do WhatsApp)
  na primeira bateria depois do restart do Docker e passou nas seguintes sem mudança de código; observar se reaparece.

## T1.2
- `tagline`, `cityLabel`, `regionLabel` em `siteSettings` (sem DDL), validados no PUT `/v1/settings/site`, expostos em `/v1/public/:slug/site`, editáveis em painel → Site → Apresentação.
- typecheck ok; test 171 pass; build ok; e2e 62/62.
