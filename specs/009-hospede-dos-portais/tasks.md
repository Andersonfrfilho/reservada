# Tasks — Spec 009

Gates de toda task: typecheck, testes do pacote/app, commit isolado. SDK: branch + changeset + testes; merge do PR do
SDK só com CI verde (pedido do dono nesta tarefa). PR do Reservada com base `staging`; merge só com ok do dono.

## Fase 1 — SDK: contato do hóspede
> 🤖 Modelo: `sonnet`

- [x] T1.1 `scheduling-contracts`: `ChannelBookingGuest` e `ChannelBooking.guest?` opcional; exportar o tipo.
- [x] T1.2 `beds24-channel-provider`: schema lê `firstName`, `lastName`, `email`, `phone`, `mobile`; mapper monta
      `guest` (celular primeiro, campos vazios viram ausentes, `guest` ausente sem nada). Teste garante que outro campo
      pessoal (`address`) não vaza. README atualizado. Changeset minor nos dois. (PR #120, publicado 0.3.0 / 0.2.0)

## Fase 2 — Reservada: gravar e anunciar
> 🤖 Modelo: `sonnet`

- [x] T2.1 Subir `scheduling-contracts` 0.3.0, `beds24-channel-provider` 0.2.0, `channel-sync-module` 0.2.1.
- [x] T2.2 `channels/channelGuest.ts`: validar o contato e calcular só os campos ainda no placeholder.
- [x] T2.3 `channelBookingApplier`: criar com o contato real + `contactId`; atualizar (datas mudaram ou não) só os
      placeholders; reserva confirmada com contato novo passa por `announceCreated`.
- [x] T2.4 `mailEvents`: sem e-mail "nova reserva para conferir" à equipe quando o canal é `ota`.
- [x] T2.5 Testes em `src/test/channelSync.test.ts`: contato real + contato + e-mail com convite e sem e-mail duplicado à
      equipe; dado inválido fica no placeholder; atualização não sobrescreve o que a equipe editou e é idempotente.

## Fase 3 — Conferência em staging (depois do merge, com ok do dono)
> 🤖 Modelo: `haiku` (aceite por comando)

- [ ] T3.1 Reserva de teste num portal (ou reenvio pela Beds24) → no painel aparecem nome, telefone e e-mail; o cliente
      aparece no cadastro; o e-mail de teste chega com "[Teste]" e o botão de convite abre a área do hóspede.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a Fase 3 da spec specs/009-hospede-dos-portais/ do reservada (leia plan.md e
tasks.md). Só depois do merge do PR em staging e com ok escrito do dono para gravar dados em staging.
Modelo: executor model=haiku; gate falhou 2x → sonnet. Registre o resultado em tasks.md.
```
