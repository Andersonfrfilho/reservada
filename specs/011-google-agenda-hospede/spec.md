# Spec 011 — Google Agenda do hóspede

Rascunho para aprovação do dono (2026-12-18). Nada implementado.

## Objetivo

O hóspede conecta a PRÓPRIA conta Google em Minha conta > Perfil e as reservas dele aparecem na agenda dele, criadas,
alteradas e apagadas sozinhas. Hoje há só o "Adicionar à agenda" (link do Google + `.ics`), que é uma cópia parada: trocar a
data ou cancelar não chega ao evento salvo.

## Decisões de desenho

1. **Reaproveita a spec 010**: `GoogleCalendarPort` (OAuth, agenda, evento, revogação), `secret-envelope` e o desenho de
   fila que reconcilia. As tabelas e a fila são NOVAS (`guest_google_connections`, `guest_google_events`,
   `guest_google_jobs`): a Google Agenda da equipe já está em produção e não é mexida.
2. **Mesmo cliente OAuth e mesmo redirect URI.** O `state` assinado ganha o tipo `guest`; o callback público existente
   despacha pelo tipo e volta ao SITE (`/conta?google=ok|erro`), não ao painel. Sem novo URI no console do Google.
3. **Escopos iguais** (`calendar.app.created`, `openid`, `email`, todos não confidenciais): agenda dedicada
   "Reservas — <empresa>" criada pelo app na conta do hóspede; o app nunca lê as outras agendas dele.
4. **O que vai ao evento** (dado do próprio hóspede, mesmo assim enxuto): pacote, datas, horário de entrada e saída,
   nº de pessoas, código, link da reserva na Minha conta e "Como chegar" (endereço/mapa da empresa). Nunca CPF, e-mail,
   telefone, valores, observações, data de nascimento nem acompanhantes.
5. **Tipos**: hospedagem, evento e mesa. Reserva `awaiting_payment` entra como "(aguardando pagamento)" e vira definitiva
   ao confirmar; `cancelled`, `refused` e `expired` apagam o evento. Troca de data atualiza o mesmo evento (id derivado).
6. **Fila (code-standart §18)**: Postgres, `SKIP LOCKED` + lease, backoff, só ids no payload, reconcilia a partir do
   estado da reserva (nunca confia no evento do gatilho), rotina diária de segurança, `auth` marca "reconectar".
7. **Consentimento e LGPD**: botão explícito com o que será enviado escrito ao lado; base legal consentimento; "Desconectar"
   revoga o token, apaga a agenda e as linhas; o pedido de exclusão da conta faz o mesmo; política de privacidade nos
   4 idiomas atualizada. O refresh token é selado (AAD empresa + conta do hóspede) e nunca volta ao navegador.
8. **Quem pode conectar**: hóspede com conta ativa e sessão. Só reservas LIGADAS à conta entram (regra de sempre: nunca
   ligar por telefone digitado).
9. **Desligado por padrão**: o mesmo `GOOGLE_CALENDAR_PROVIDER` e uma chave por empresa
   (`siteSettings.guestGoogleCalendar.isEnabled`, Empresa > Reservas). Sem provedor ou com a chave desligada a seção
   some do site.
10. **Convive com o `.ics`**: o menu "Adicionar à agenda" continua para quem não quer conectar; o `.ics` do e-mail
    ganha `UID` estável e `SEQUENCE` crescente para atualizar quem salvou por arquivo.

## Pontos a confirmar antes de codar

- **Aviso do Google**: com escopos só não confidenciais o app em produção não deveria exigir verificação, mas isso precisa
  ser conferido numa conexão real com uma conta que não é de teste, antes de o cliente prometer a funcionalidade.
- **Teto de abuso**: limite de conexões por IP e de reconexões; reconciliação diária só de quem tem reserva à frente.
- **Textos**: pt-BR, en, es, zh-CN em `account.googleCalendar.*`.

## Fases

1. Tabelas, vault, serviço de conexão, rotas (`/v1/public/:slug/guests/me/google-calendar/*`), callback por tipo.
2. Eventos desejados (função pura) + fila + gatilhos (`realtimeHub.onPublish`, conexão nova, rotina diária, exclusão de conta).
3. Site: seção em Perfil, estados (conectado, reconectar, aguardando nova tentativa), textos nos 4 idiomas.
4. `.ics` com `UID`/`SEQUENCE`; política de privacidade; revisão de telas em 1366/1150/768/375; teste real com conta fora da lista de teste.

## Testes

Porta falsa (`createFakeGoogleCalendar`): criar, trocar data, cancelar, expirar, pagamento confirmando, token revogado,
agenda apagada no Google, troca de conta, exclusão da conta, hóspede A nunca vê reserva do B, mesmo evento não duplica.
