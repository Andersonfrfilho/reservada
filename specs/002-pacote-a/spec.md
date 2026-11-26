# Spec 002 — Pacote A (Atendente) do cliente piloto

> Situação: **em execução** · Criada em 2026-11-25 · Fonte normativa: o escopo contratado (arquivado fora do repositório)
> — onde esta spec e o escopo contratado divergirem, vale o escopo contratado. A spec 001 continua sendo o desenho do
> produto inteiro (Pacotes B e C); esta é o recorte contratado agora.
> Pedido extra do cliente: aviso (pop-up) no site.
> Orientação do Anderson (2026-11-25): mensagens do robô humanizadas, calorosas e com emojis; telas caprichadas,
> verificadas no navegador contra o protótipo; nenhum fluxo pela metade.

## 1. Escopo

Entra (conforme o escopo contratado):

| # | Item | Origem |
|---|---|---|
| A1 | Robô no WhatsApp oficial: boas-vindas, menu, caminhos hospedagem, restaurante e eventos, dúvidas frequentes por palavra-chave, passagem ao atendente com resumo, horário de atendimento | escopo contratado |
| A2 | Cardápio no painel (CRUD, foto opcional, disponível/indisponível, dias e horários), consulta pelo robô e pedido antecipado registrado pelo robô | escopo contratado |
| A3 | Tabela de pacotes e valores no painel, informada pelo robô; preço fixo, sem variação por data | escopo contratado |
| A4 | Pedido de reserva pelo formulário do site e pelo WhatsApp, como pré-reserva no painel; atendente confirma ou recusa e responde pelo WhatsApp a partir do painel; CRUD de reservas; acesso do hóspede (cadastro, login, consulta do status) | escopo contratado |
| A5 | Painel da equipe no computador e no celular: conversas, assumir e devolver, usuários com perfis, menus e respostas do robô, FAQ, cardápio, pacotes, reservas, horário | escopo contratado |
| A6 | Botões das redes sociais e de compartilhar, Meta Pixel e Google Tag com aviso de cookies e evento de pedido de reserva | escopo contratado |
| A7 | Aviso (pop-up) no site, com período, desconto e condições definidos pela empresa | pedido extra do cliente, 2026-11-25 |

Não entra (fora do escopo do Pacote A): agenda, bloqueio de datas, consulta automática de disponibilidade, preço por data,
pagamento de qualquer coisa pelo sistema, chat no site, portais (Booking/Airbnb/Expedia), lembretes e notificações
automáticas, área completa do cliente, painel do dono com indicadores, Instagram/Facebook Direct, IA paga, nota
fiscal, site novo. Bio dos perfis e conta de anúncios são tarefas manuais, fora do código.

## 2. Atores

- **Contato / hóspede**: fala com o robô no WhatsApp ou usa o formulário e a área do hóspede no site.
- **Equipe** (perfis fixos): **Dono** (`owner`, tudo), **Gerente** (`manager`, tudo menos usuários),
  **Recepção** (`front_desk`: conversas, reservas e pedidos; vê cardápio e pacotes, não edita robô nem catálogo).
- **Robô**: primeiro atendimento, sem IA paga.

## 3. Histórias e critérios de aceite

Cada critério tem um id; os testes automatizados citam o id no nome (`A1.3 …`).

### A1 — Robô no WhatsApp

- **A1.1** Primeira mensagem de um contato → robô responde com a boas-vindas e o menu principal em *list message*.
  O menu e os textos vêm do banco (editáveis no painel), nunca do código. Tom caloroso, com emojis.
- **A1.2** Opções do menu, cada uma com uma ação: pacotes de hospedagem, pacotes de eventos, cardápio do restaurante,
  pedido antecipado, pedido de reserva, dúvidas frequentes, falar com atendente, ou resposta de texto livre.
  Opção pausada não aparece.
- **A1.3** Texto livre fora de um passo de coleta → procura na base de perguntas frequentes por palavras-chave
  (sem acento, sem caixa). Achou → responde; não achou → diz que não entendeu e reapresenta o menu com a opção de
  atendente. Nunca inventa preço, data ou regra.
- **A1.4** "atendente", "humano" ou a opção do menu, em qualquer ponto → conversa vai para a fila do painel com o
  resumo do que o contato já informou. Dentro do horário: avisa que um atendente vai responder. Fora do horário:
  avisa o horário e registra o pedido de retorno.
- **A1.5** "menu", "início" ou "voltar", em qualquer ponto → volta ao menu principal.
- **A1.6** Webhook valida `X-Hub-Signature-256` sobre o corpo cru com o app secret; assinatura ausente ou errada → 401
  e nada é gravado; sem segredo configurado, o servidor não sobe (fail-closed). `GET` responde o `hub.challenge` só
  com o verify token certo.
- **A1.7** Mensagem repetida (mesmo id da Meta) não é processada duas vezes. Mensagem gravada antes do
  processamento; falha no processamento é retentada, nunca perdida. Mensagens da mesma conversa são processadas
  uma de cada vez.
- **A1.8** Nenhum telefone inteiro nem corpo de mensagem no log.

### A2 — Cardápio e pedido antecipado

- **A2.1** Painel: criar, editar e excluir item com nome, descrição, categoria, preço, foto opcional (até 2 MB, JPEG,
  PNG ou WebP), disponível sim/não, dias da semana e horário em que é servido.
- **A2.2** Robô mostra o cardápio por categoria com preço; item indisponível não aparece; item fora do dia escolhido
  não entra no pedido.
- **A2.3** Pedido antecipado pelo robô: data (hoje ou futura), horário, itens e quantidades (lista), observação,
  resumo e confirmação → pedido `pending` no painel. O robô diz que a equipe vai confirmar e que o pagamento é combinado com a empresa.
- **A2.4** Painel: lista de pedidos com filtro por status; atendente marca `confirmed`, `cancelled` ou `delivered`.

### A3 — Pacotes e valores

- **A3.1** Painel: criar, editar, pausar e excluir pacote com nome, categoria (hospedagem ou evento), preço (ou
  "sob consulta"), o que inclui, capacidade e observação.
- **A3.2** Robô lista os pacotes da categoria com preço e o que inclui, e oferece "Quero reservar" e "Falar com
  atendente". Pacote sem preço aparece como "sob consulta".

### A4 — Reservas

- **A4.1** Robô coleta nome, tipo (hospedagem ou evento), pacote (opcional), data de entrada e de saída (ou do
  evento), número de pessoas e observação; mostra o resumo; confirmado → pré-reserva `pending`, canal `whatsapp`,
  com o telefone do contato. Datas inválidas ou no passado são recusadas com explicação.
- **A4.2** Formulário do site com os mesmos dados, mais e-mail e telefone, aceite da finalidade dos dados (LGPD) e
  limite de envios por IP → pré-reserva `pending`, canal `site`. Dispara o evento de conversão (A6.3).
- **A4.3** Painel: lista de reservas com filtro por status e canal; detalhe; criar, editar e cancelar com status
  `pending`, `confirmed`, `refused`, `cancelled`; toda mudança de status grava auditoria. O sistema não confere
  disponibilidade (fora do escopo do Pacote A).
- **A4.4** Painel: "Responder pelo WhatsApp" abre a conversa do contato com uma mensagem sugerida, editável, enviada
  só quando o atendente clica (sem disparo automático). Fora da janela de 24 h da Meta, o envio só sai por modelo
  aprovado e o painel avisa.
- **A4.5** Área do hóspede: cadastro (nome, e-mail, telefone, senha ≥ 8), login e lista das próprias reservas com o
  status em português; só consulta. Reserva feita logada fica ligada à conta. Senha guardada com hash forte; sessão
  em cookie `HttpOnly`. Hóspede nunca vê reserva de outro.

### A5 — Painel da equipe

- **A5.1** Entrada por e-mail e senha; access token curto (15 min) + refresh rotativo em cookie `HttpOnly`; 5 erros
  seguidos bloqueiam 15 min e gravam auditoria.
- **A5.2** Conversas: lista (pedidos de atendente primeiro), histórico, resumo coletado; **assumir** (robô para de
  responder naquela conversa) e **devolver** (robô volta ao menu); resposta do atendente sai pelo WhatsApp. Assumir e
  devolver gravam auditoria. Lista atualiza sozinha.
- **A5.3** Usuários: dono cria, muda perfil e desativa (nunca apaga). Permissão checada na API, por rota e por
  tenant; esconder botão não é controle de acesso.
- **A5.4** Robô: editar textos (boas-vindas, fora do horário, atendente, não entendi…), opções do menu (ordem,
  título, ação, pausa) e a base de perguntas frequentes (pergunta, resposta, palavras-chave).
- **A5.5** Horário de atendimento por dia da semana, no fuso da empresa.
- **A5.6** Funciona em 375 px de largura. Toda tela fecha com a atribuição da Ada no rodapé.
- **A5.7** Simulador do WhatsApp no painel (só fora de produção): conversar com o robô como um contato, para testar
  sem número da Meta.

### A6 — Redes sociais, Pixel e Google

- **A6.1** Painel (dono/gerente): links das redes (Instagram, Facebook, TikTok, YouTube, WhatsApp), id do Meta Pixel
  e do Google Tag.
- **A6.2** Formulário e área do hóspede mostram os botões das redes cadastradas e os de compartilhar (WhatsApp,
  Facebook, copiar link), sem script de terceiro para compartilhar.
- **A6.3** Aviso de cookies: Pixel e Google Tag só carregam depois do aceite; pedido de reserva enviado dispara `Lead`
  no Pixel e `generate_lead` no Google.

### A7 — Aviso do site (pop-up)

- **A7.1** Painel: ligar/desligar, título, texto, desconto, condições (pode ficar vazio: aparece "Condições completas
  em breve"), botão (texto e link) e período de exibição (início e fim).
- **A7.2** Site: o pop-up aparece dentro do período, uma vez por visitante (dispensado fica dispensado), fecha por
  botão, por Esc e clicando fora; acessível (`role="dialog"`, foco preso).
- **A7.3** Um `<script>` de uma linha publica o mesmo aviso no site atual da empresa (qualquer gerenciador de site).
- **A7.4** Semente: aviso de exemplo com janela longa; período, desconto e condições vêm do cadastro da empresa.

## 4. Requisitos não funcionais

- Roda local com um comando (`make up`, `make dev`); depois, Railway no workspace AdA Technology (com confirmação).
- Postgres + Drizzle; sem ENUM nativo; UUID nas PKs; `tenant_id` em toda tabela de negócio.
- Envio ao WhatsApp atrás de uma interface: em dev, o simulador do painel grava as mensagens sem chamar a Meta.
- LGPD: sem PII em log; hóspede informado da finalidade no formulário (conforme o escopo contratado).
