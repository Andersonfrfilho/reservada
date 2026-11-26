# Spec 005 — Sede e filiais (rascunho)

> Pedido do Anderson (2026-11-26). Executar **depois** da spec 004 (empresa como dado e publicação).
> Modelo de implantação continua: um deploy no Railway por **empresa contratante**; a empresa pode ter várias
> **unidades** (sede e filiais).

## O que é de cada unidade (decidido)

- Endereço e localização ("Como chegar").
- Horário de atendimento.
- WhatsApp próprio (o robô atende por unidade).
- Pacotes/chalés e cardápio.
- Equipe: recepção e gerente veem só a sua unidade; o dono vê todas.

## O que continua da empresa

- Nome, marca (logo, favicon, cores), site, textos padrão do robô, FAQ comum, Novidades.
- Fallback: sem configuração, o app mostra o nome e a marca do produto ("Reservada").

## Escolha da unidade pelo cliente

Configurável por empresa (decidido): o site e o robô podem perguntar a unidade no início, ou a unidade é deduzida pela
entrada (número de WhatsApp da unidade, endereço/caminho do site da unidade). [NEEDS CLARIFICATION] padrão quando há uma
unidade só (sem pergunta) e o que acontece com uma reserva que precisa mudar de unidade.

## Impacto já previsto

- Favicon/marca resolvidos por `DEFAULT_TENANT_SLUG`; se um dia uma instância servir várias empresas, resolver o tenant pelo host.
- O pacote da empresa (`tenant-pack/v1`, spec 004) nasce com `units: []`; com uma unidade só, ela é a sede.
- Reservas, pedidos, conversas, horários, catálogo, permissões e relatórios ganham `unitId`.
- O `meta-whatsapp-module` precisa de vários números por empresa (checar suporte nos SDKs antes de desenhar).

## Franquias (lembrete do dono, 2026-11-26)

A empresa pode ter **franquias**, não só filiais. A diferença que pesa no desenho: a franquia é outra pessoa jurídica.

- **Por unidade, além do que já está acima:** razão social e CNPJ, certificado digital A1 (nota fiscal sai pelo CNPJ da
  unidade), endereço fiscal, e — quando entrar pagamento — a conta de recebimento.
- **Marca:** da empresa por padrão (logo, cores, fonte), com sobrescrita opcional por unidade.
- **Dados de hoje que nasceram no nível da empresa e descem para a unidade:** horário com intervalos e exceções
  (`tenants.business_hours`/`business_exceptions`), localização (`site_settings.location`), WhatsApp/conexão, figurinha de
  boas-vindas (se a marca da unidade divergir), catálogo/pacotes/cardápio, reservas (inclusive mesa), pedidos,
  datas bloqueadas, clientes (o cliente é da empresa; o histórico mostra a unidade), notificações do sino (por unidade e
  papel), certificado A1 (seção Empresa → Certificado vira por unidade).
- **Filtros e telas:** toda listagem do painel ganha filtro "Unidade" (seleção múltipla, §7); dono vê todas, gerente e
  recepção só as suas.
- **Robô e site:** mensagens de horário, "Como chegar" e resumo usam a unidade da conversa/da reserva.
- [NEEDS CLARIFICATION] franqueado tem login de dono da própria unidade? O franqueador vê os números de todas?
