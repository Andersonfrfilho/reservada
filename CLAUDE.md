# CLAUDE.md — reservada

Contexto do projeto para a I.A. Atualizar ao fim de toda mudança de arquitetura, rota nova ou regra de negócio
(§14 do `code-standart.md`).

## O que é

Atendimento por WhatsApp + agenda de reservas para hospedagem rural, restaurante e locação de espaço para eventos.
Multi-estabelecimento desde o início (`tenant`), mas com um cliente só: Sítio da Véinha.

## Estado

Só a spec 001 existe (`specs/001-atendimento-e-reservas/`). Nenhum código ainda.
Spec com `[NEEDS CLARIFICATION]` aberto: **não executar** antes de as perguntas do `spec.md` §8 serem respondidas.

## Base reaproveitada

O `../comandada` já tem: webhook da Meta Cloud API, fluxo de conversa, atendente humano assumindo a conversa,
pagamento pelo WhatsApp, painel React. Antes de escrever algo dessas áreas, ver como o comandada resolveu
(`graphify-out/` dele existe). A decisão do que copiar e do que reescrever é a T0.1 da spec 001.

## Regras que mais pesam aqui

- Sem PII em log (telefone mascarado, nunca corpo de mensagem) — `security.md` §1.
- Webhook da Meta valida `X-Hub-Signature-256` com `rawBody`, fail-closed.
- Disponibilidade é garantida pelo banco (constraint de exclusão), nunca só por checagem no código.
- Railway, workspace AdA Technology, ambientes `staging`/`production`.
- **Toda tela fecha com a atribuição da Ada Technology no rodapé, com a marca.** Regra global em
  `~/.claude/rules/ada-branding.md` § "Atribuição no rodapé do produto (software, não documento)"; mesmo padrão do
  `comandada` (`apps/web/src/components/brand/AppFooter.tsx`) e do `transportada` (`Footer.component.tsx` da landing).
  Marca branca: `© <ano> Sítio da Véinha. Todos os direitos reservados.` + `Plataforma Reservada — uma solução
  Ada Technology` (link `https://adatechnology.com.br`, `rel="noreferrer"`, ano do relógio). Telas da própria
  plataforma (índice, painel, WhatsApp): `© <ano> Ada Technology — Reservada`. Marca: `ada-technology.png`, copiada de
  `transportada/apps/frontend-landing/public/icons/` (arquivo canônico da regra global) para
  `docs/preview/assets/icons/`; componente único `docs/preview/assets/ada-attribution.js` + `.css`.
- **Logo da Ada em documentos (propostas, contratos): onde o nome "Ada Technology" já aparece escrito ao lado ou
  abaixo do logo (rodapés), usar só o símbolo** (`docs/preview/assets/icons/ada-technology.png`, a pirâmide), nunca o
  logo completo com "ADA TECHNOLOGY" — senão o nome aparece duas vezes. O logo completo fica só onde o nome não
  está escrito (topbar).
  No rodapé, o nome aparece **uma vez só**: símbolo + a linha "© <ano> Ada Technology. Todos os direitos reservados.",
  sem título "Ada Technology" em negrito.
- **Orçamentos: embutir no preço o custo do plano do Claude pelos meses de desenvolvimento**, proporcional ao uso no
  projeto (horas ÷ 120 h/mês); nunca mostrar como item ao cliente; registrar no orçamento interno o plano e o valor
  embutido. Escala por nível: opção mais básica = Claude Pro (US$ 20/mês); intermediárias = Max 5x (US$ 100/mês);
  a mais completa = Max 20x (US$ 200/mês). Câmbio do dia (PTAX). Entra como custo direto antes da divisão de 50% do
  lucro com a P.O., e o preço sobe para manter a nossa parte.
