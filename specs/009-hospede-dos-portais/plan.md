# Plano — Spec 009: hóspede das reservas dos portais

> Pedido do Anderson (2026-12-09). Produto genérico: nada de empresa cliente aqui.
> 🤖 Modelo: desenho `opus` (esta nota); execução `sonnet`.

## Problema

A reserva que chega de Booking.com/Airbnb/Expedia/Decolar pela Beds24 entrava com nome fixo "Reserva <portal>",
telefone vazio e sem e-mail. A equipe não sabia quem vinha, o hóspede não ia para o cadastro de clientes, não recebia
os e-mails da reserva e não tinha como entrar na área do hóspede. A conexão de produção já tem a permissão
`bookings-personal:read`, então a Beds24 manda nome, e-mail e telefone.

## Onde mora cada peça

| Peça | Onde | Por quê |
|---|---|---|
| `ChannelBooking.guest?: { name?, email?, phone? }` | `@adatechnology/scheduling-contracts` 0.3.0 | Qualquer channel manager tem contato do hóspede; opcional, não quebra ninguém |
| Ler `firstName`/`lastName`, `email`, `mobile` (senão `phone`) | `@adatechnology/beds24-channel-provider` 0.2.0 | Tradução do fornecedor |
| Validar, gravar, ligar ao contato/cliente, disparar e-mails | Reservada, `modules/channels/channelGuest.ts` + `channelBookingApplier.ts` | Regra de produto |

## Decisões

1. **Dado só quando a Beds24 manda.** Sem `guest` (chave sem permissão, bloqueio, campo vazio) a reserva continua com
   "Reserva <portal>" e telefone vazio, como antes.
2. **Validação na entrada, campo a campo.** Nome: espaços juntados, até 120 caracteres. E-mail: `zod.email()`, minúsculo,
   até 200. Telefone: `normalizePhone` (o mesmo do site); número com `+` vale como internacional, sem `+` só como
   brasileiro. Campo inválido fica no placeholder; os outros entram.
3. **Não sobrescrever o que a equipe editou.** Atualização do portal só preenche campo que ainda está no placeholder:
   nome igual a "Reserva <portal>", telefone vazio, e-mail nulo. Vale para mudança de datas e também para reserva com as
   mesmas datas (o planner do SDK devolve `ignore/unchanged`; o applier aproveita para preencher o hóspede). Reservas
   antigas com placeholder ganham o contato na próxima vez que a Beds24 as reenviar (webhook ou reconciliação).
4. **E-mail de repasse do portal é contato válido.** `@guest.booking.com` (e equivalentes) entrega ao hóspede; entra como
   qualquer outro e-mail.
5. **Mesmo caminho da reserva direta, sem duplicar código.**
   - Telefone válido → `ContactsRepository.upsert` (grava `contactId`) → `onUpserted` → `customersSync` liga/cria o
     cliente no cadastro, como no site.
   - Reserva confirmada cujo contato acabou de chegar → `reservationsService.announceCreated(view)` → `onCreated`: e-mail
     "pré-reserva recebida" com o botão de convite para a área do hóspede (token de reivindicação), e `publish` → e-mail
     "reserva confirmada" (os dois com chave de deduplicação: nunca saem duas vezes).
   - Área do hóspede pelo **convite do e-mail** (fluxo de reivindicação do site). Não se liga a conta automaticamente pelo
     telefone vindo de fora: só o canal WhatsApp faz isso hoje, e um telefone digitado no portal não prova posse.
   - Reserva em conflito (fica `pending`) guarda o contato, mas não dispara e-mail ao hóspede: a equipe resolve antes.
6. **Sem e-mail duplicado para a equipe.** O `onCreated` não manda o e-mail "nova reserva para conferir" quando o canal é
   `ota`: a equipe já recebe o aviso do portal no sino (com portal e código), e "confirme ou recuse" não vale para reserva
   já confirmada no portal.
7. **LGPD.**
   - Minimização: só nome, e-mail e telefone; nada de endereço, documento, nacionalidade, comentário.
   - Nenhum log com o contato (os logs do applier só têm `tenantId`, `externalBookingId` e códigos).
   - O histórico da reserva usa `diffReservationRows`, que já esconde telefone e e-mail (nome aparece, como na edição
     pelo painel).
   - Base legal: execução do contrato de hospedagem que o hóspede fez no portal.

## Fora do escopo / em aberto

- Idioma do e-mail: a Beds24 manda `lang`; hoje o e-mail sai em português (padrão sem idioma). Ler `lang` é uma melhoria
  separada, também geral para o SDK.
- Telefone estrangeiro sem `+` (ex.: número americano de 10 dígitos) é lido como brasileiro, como no site.
- WhatsApp ao hóspede do portal: nenhuma mensagem nova; o WhatsApp de criar senha continua exigindo conta já ligada.
