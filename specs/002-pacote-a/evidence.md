# Evidências — Spec 002 (Pacote A)

Data: 2026-11-25. Ambiente: local (Postgres em Docker `-p reservada`, API em `:4100`, `WHATSAPP_MODE=simulator`).

## Testes automáticos (`make test` → 25 passando)

| Critério | Teste |
|---|---|
| A1.1 | `conversationEngine.test.ts` "first message greets…"; `api.test.ts` "first message is answered with welcome and menu" (ordem contato → texto → lista) |
| A1.3 | engine "free text answered from the FAQ…", "unknown text twice…"; api "FAQ answer comes from the seeded knowledge base" |
| A1.4 | engine "inside business hours…", "out of hours…", "bot stays silent…" |
| A1.5 | engine "voltar in the middle of a flow…" |
| A1.6 | api "GET answers the challenge…", "POST without a valid signature…" |
| A1.7 | api "a repeated id is processed once" |
| A1.8 | api: log capturado não contém o telefone nem o texto da mensagem |
| A2.1 | api "photo upload rejects files that are not images" (415 por assinatura de bytes, não pela extensão) |
| A2.2 / A2.3 | engine "advance order only offers dishes served that day…" |
| A3.2 | engine "packages show price, quote-only label…" |
| A4.1 | engine "reservation request collects the data…" (data inválida, passada e saída antes da entrada recusadas) |
| A4.2 | api "site request needs the privacy consent and lands as pending" |
| A4.3 | api "status change is audited" |
| A4.5 | api "a guest only sees the reservations made in their own account" |
| A5.1 | api "five wrong passwords lock the account" |
| A5.2 | api "takeover silences the bot, staff replies go out, release brings the menu back" |
| A5.3 | api "front desk cannot manage users…", "the last owner cannot be deactivated" |
| A7.1 / A7.2 | api "the public site shows the announcement only inside its period" |
| Docs | api "every route is in the OpenAPI document" |

## Verificação no navegador (painel e site servidos pela API em `:4100`)

- Simulador: "Bom dia" → menu → Hospedagem → Ver detalhes → Quero reservar → datas, pessoas, nome, observação →
  "Enviar pedido" → código `RES-…` e "Posso te ajudar em mais alguma coisa? 💚".
- Reservas: a pré-reserva do robô aparece com canal WhatsApp; Confirmar muda o status e grava "Mudou o status de uma
  reserva" no histórico; "Responder pelo WhatsApp" traz a mensagem sugerida e envia ("Mensagem enviada pelo WhatsApp").
- Pedido antecipado pelo simulador (API): dia → horário → pessoas → categoria → prato → quantidade → observação →
  confirmação; pedido `PED-…` aparece em Pedidos com total R$ <total>.
- Site: pop-up de inauguração com "Condições completas em breve"; Esc fecha e não volta; pedido enviado com código;
  conta criada e "Minhas reservas" vazia (pedido feito sem login não aparece, de propósito).
- Cookies: sem aceite nenhum rastreador carrega; com IDs de teste e aceite, carregam `fbevents.js` e `gtag/js`
  (CSP liberada só para Meta e Google). IDs de teste removidos depois.
- `aviso.js` na página de demonstração renderiza o pop-up em Shadow DOM.
- 375 px: as 11 telas do painel sem rolagem horizontal.
- Capturas (fora do git): `docs/shots-002/`.

## Correções feitas na verificação

- Mensagens gravadas na mesma transação saíam fora de ordem (mesmo `now()`): passaram a usar `clock_timestamp()`.
- O site lia a resposta sem o envelope `{ data }` e quebrava; corrigido no cliente e no `aviso.js`.
- Pacote único virava botão com nome cortado: agora "🔎 Ver detalhes"; vários pacotes vão em lista com preço.
- "Oi" no meio de uma lista caía em "não entendi": textos fora de coleta passam pelo menu/FAQ.
- Pedido antecipado com 56 pratos: agora escolhe a categoria antes do prato.
- Botão "🙋 Falar com a equipe" passava de 20 caracteres: virou "🙋 Chamar a equipe".
