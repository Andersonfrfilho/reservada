# Levar o staging para a produção — o que conferir

Lista genérica (vale para toda empresa). As decisões de cada cliente — número do WhatsApp, foto de perfil, textos,
regras do cardápio, datas bloqueadas — ficam **fora do repositório**, em
`ada-technology/projetos-fechados/<cliente>/DECISOES.md`. Ler esse arquivo antes de começar e conferir cada item contra ele.

## Antes de publicar

- [ ] Ler o `DECISOES.md` do cliente e a última conversa: nada aprovado lá pode ficar diferente na produção.
- [ ] Ok escrito do dono **na conversa da tarefa**, com o que vai subir (código e/ou dados).
- [ ] Saber qual versão cada serviço da produção roda (`railway deployment list`) e publicar **só a mudança aprovada** sobre
      essa versão — nunca o HEAD inteiro com trabalho ainda em teste.
- [ ] Testes da área mexida e typecheck de api, site e painel passando na árvore que vai subir.

## Código (cada serviço que a mudança toca)

- [ ] `api` e `worker` juntos quando mexer em robô, filas, pedidos ou e-mail (o robô roda no worker).
- [ ] `frontend-site` e `frontend-panel` quando mexer em front ou em `frontendServer.ts`.
- [ ] Todos os serviços em `SUCCESS` e `/v1/health` com `status: ok`.

## Testes obrigatórios antes de levar à produção

- [ ] Painel em tamanho de notebook: `node scripts/e2e/conversationLayoutChecks.mjs` contra o staging (1366×625, 1280×600,
      1093×520 = navegador em 125%). A conversa aparece e o campo de resposta fica visível sem rolar a página.
- [ ] Toda tela do painel mexida aberta também em 1366×625 (notebook com a barra do navegador e a do Windows), não só em tela grande.
- [ ] Resumo da conversa no painel com todos os dados que o robô coletou: tipo, **pacote/produto escolhido**, datas, adultos,
      crianças, nome, e-mail e observação. Conferido numa conversa de teste feita até o fim no simulador do staging.

## Dados do cliente (o que não viaja com o código)

- [ ] Configurações do site (`site_settings`): WhatsApp, redes sociais, plantão, avisos, horários, temporadas, datas bloqueadas.
- [ ] Página de links: URL e texto de cada botão (o número do WhatsApp aparece dentro da URL).
- [ ] Cardápio: seções, ordem, preços e atributos (`includedSides`, `isSoldWithDish`, idade mínima).
- [ ] Traduções (`entity_translations`) do que mudou em português.
- [ ] Textos do robô editados (Robô → Textos) e grafos editados no painel.
- [ ] Campanha/cupom: janela, percentual, se é automática.
- [ ] Toda gravação de dado em produção por script de uso único (use cases ou SQL com auditoria), sem PII no terminal.

## WhatsApp (fora do banco)

- [ ] Foto de perfil, descrição e site do número de produção (`/{phone-number-id}/whatsapp_business_profile`): iguais ao
      definido no `DECISOES.md`.
- [ ] Figurinha de boas-vindas: estilo e imagem de origem.
- [ ] App certo assinado na WABA, webhook verificado e token com `whatsapp_business_messaging`.

## Infra

- [ ] Variáveis do serviço (sem imprimir valor; comparar por nome e por hash).
- [ ] Domínios: site e painel com o par `www` (301 para sem www); api sem www.
- [ ] Bucket do ambiente respondendo um objeto real por URL assinada (200).

## Depois de publicar

- [ ] Conferir no endereço público de produção cada item publicado (texto, número, preço, foto), não só o staging.
- [ ] Registrar no `DECISOES.md` do cliente o que mudou e a data.
