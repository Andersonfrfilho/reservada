# Checklist de ajustes (2026-11-26)

Tudo o que o dono apontou e tudo o que foi achado na revisão. Servidor de validação: http://localhost:4120 (cliente piloto).
Capturas lado a lado em `docs/shots-007/` (fora do git).

Status: ✅ pronto e conferido com captura · 🟡 pronto, falta conferência final · ⏳ em andamento · ❓ aguarda decisão do dono

## Apontado pelo dono

| # | Item | Status | Captura |
|---|---|---|---|
| 1 | Login do painel com logo e dados da empresa do banco; login do dono funcionando | ✅ | conta-4120.png |
| 2 | Servidor único (4120) refletindo cada ajuste na hora | ✅ | — |
| 3 | Rodapé do site igual ao preview (Siga/Compartilhe alinhados) | ✅ | footer-1366/375.png |
| 4 | Rodapé sempre no fim da tela (painel e site, páginas curtas) | ✅ | medido em 1366, 1115×1400 e 375 |
| 5 | Seletor de datas do preview com feriados em todo o site | ✅ | picker-desktop/mobile.png |
| 6 | Card sem foto com espaço reservado | ✅ | card-sem-foto-desktop.png |
| 7 | Seleção de pacote agrupada (sem select nativo) | ✅ | a-select-desktop.png |
| 8 | Tooltip em todas as pílulas (mouse, teclado, toque) | ✅ | tooltip-1366/375.png |
| 9 | Tela do restaurante: fotos, cardápio agrupado, lateral com horário e "Reservar mesa" | ✅ | restaurante-1366.png |
| 10 | Galeria do detalhe adapta ao número de fotos | 🟡 | galeria-*.png |
| 11 | Datas já reservadas bloqueadas por unidade; reserva sobreposta recusada | 🟡 | picker-ocupado-*.png |
| 12 | Botões "Ver datas", "Reservar" e "Pedir orçamento" com fluxos próprios | 🟡 | botoes-*.png |
| 13 | Nada pelo WhatsApp por enquanto; sem textos prometendo resposta por lá | 🟡 | — |
| 14 | Login do hóspede por telefone + CPF; conta criada na reserva; e-mail opcional | 🟡 | conta-cpf-1366/375.png |
| 15 | Tela de login da Área do hóspede igual ao preview | 🟡 | login-desktop.png |
| 16 | Logo do login do painel maior | ✅ | — |
| 17 | Logo gigante em Reservas/Pedidos | ✅ | — |
| 18 | Menu lateral e telas em branco | ✅ | — |
| 19 | Horário em 24 h (sem AM/PM) | ✅ | sweep-horario-timeinput-1366.png |
| 20 | Horário com intervalos, "copiar para todos", exceções por data; layout do cartão | 🟡 | horario-1366.jpg, horario-375-datas-especiais.jpg |
| 21 | Horário dentro de Empresa (sai do menu) | 🟡 | — |
| 22 | Ícone da aba com a marca da empresa | 🟡 | — |
| 23 | Nenhum select nativo no painel e no site | 🟡 | — |
| 24 | /painel/site: formulário alinhado, seletor visual de ícone, botões no padrão | 🟡 | site-settings-*.png |
| 25 | Prévia ao vivo do site com destaque e rolagem até o trecho editado | 🟡 | site-settings-preview-*.png |
| 26 | Prévia: zoom, expandir, coluna fixa, destaque da seção em foco | 🟡 | site-preview-zoom-*.png | — |
| 26b | Prévia com zoom: arrastar para os lados; "Expandir" em 50% com divisória arrastável | ✅ | site-preview-split-1366/375.png |
| 27 | Seletor de ícone sem sobrepor o campo vizinho | 🟡 | — |
| 28 | Faixa cinza ao salvar o Site; logos da Marca cortados | ✅ | site-salvar-1366/1115/375.png | — |
| 28b | Cards da mesma linha com a mesma altura e botões alinhados no rodapé (Marca e todas as grades de cards do painel e do site) | ⏳ Marca; resto na auditoria | — |
| 29 | Redes sociais com logos oficiais e telefone com máscara | ✅ | redes-1366/375.png |
| 30 | Botão "Copiar código" com espaçamento e URL pública | ✅ | aviso-preview-1366/375.png |
| 30b | Prévia do aviso no site atual dentro de "Publicar no site atual" (ao vivo) | ✅ | aviso-preview-1366/375.png |
| 31 | Fotos em lote: várias de uma vez, arrastar, reordenar, remover em lote | ✅ | fotos-lote-1366/375.png |
| 31b | "Enviar foto" como tile tracejado no fim da grade (não colado ao primeiro card) | ✅ | fotos-lote-1366/375.png |
| 32 | Editor de foto (recorte, girar, brilho, ponto focal, versões) | 🟡 PR #38 da lib; lado do app ainda fora de commit | editor-foto-1366/375.png |
| 33 | Usuários: foto (enviar, recortar, editar, remover) e papel com descrição | ✅ | usuarios-*.png, usuarios-foto-*.png |
| 34 | Catálogo: aviso ao salvar produto, miniaturas, fechar painel ao trocar de aba | 🟡 | — |
| 34b | Lista de produtos pelo §7 (tabela, zebra, filtros, ordenação, lote, paginação) | 🟡 PR #41 da lib | produtos-lista-*.png |
| 35 | Catálogo: clicar no catálogo abre os produtos dele | ⏳ | — |
| 36 | Novidades com as cores do painel | 🟡 | sweep-novidades-teal-1366.png |
| 37 | Editor de Novidades: formatação, emoji, imagens no texto, data/hora do preview | 🟡 | PR #33 da lib |
| 38 | Novidades: abas por status, modelos, republicar, agendamento recorrente | 🟡 PR #35 da lib | novidades-*.png |
| 39 | Novidades: link curto (id + slug) e redirecionamento | 🟡 PR #35 | — |
| 40 | Novidades: posts de demonstração | ✅ | — |
| 41 | Novidades: tag selecionada legível e rótulos legíveis das tags | 🟡 PR #35 | — |
| 42 | Página do post e lista de Novidades no visual do site | 🟡 | post-*.png, novidades-lista-*.png |
| 43 | Logos oficiais das redes e do botão do WhatsApp | 🟡 | fab-*.png |
| 44 | Reserva de mesa no site, sem WhatsApp | 🟡 | mesa-1366/375.png |
| 45 | Pedido antecipado pelo site (reserva de mesa e Área do hóspede) | 🟡 | pedido-site-1366/375.png |
| 46 | Pedidos de demonstração (pelo robô) | ✅ | pedidos-demo-1366.png |
| 47 | Busca por dígitos do telefone, enquanto digita | 🟡 Pedidos/Reservas/Atividade; Usuários e Conversas dependem dos SDKs | — |
| 48 | Filtros de data por período, com digitação e atalhos | 🟡 | filtros-*.png | — |
| 49 | Listas pelo web.md §7 (tabela, ordenação, filtros múltiplos, lote, paginação, busca à esquerda) | 🟡 Pedidos, Reservas, Atividade, Clientes, Usuários, Produtos; Novidades e Documentos via PRs | — |
| 50 | Tabela de Reservas cortada à direita; pré-reservas de teste repetidas | 🟡 tabela; ❓ limpeza aguarda OK | — |
| 51 | Páginas Clientes e Documentos | 🟡 | clientes-*.png, documentos-*.png |
| 52 | Área WhatsApp no menu (Conversas, Documentos, Respostas rápidas, Conexão; Modelos da Meta fora do Pacote A) | 🟡 | whatsapp-conexao-*.png |
| 53 | Menu Empresa (CNPJ, marca, cores, fonte, endereço, certificado A1) | 🟡 | empresa-*.png |
| 54 | Sino de notificações em tempo real | 🟡 | sino-1366/375.png |
| 55 | Resumo da conversa sem texto inacessível (tooltip ou lista completa) | 🟡 PR #37 da lib | resumo-lista-*.png |
| 55b | Robô: "sair/cancelar/voltar/menu/atendente" em qualquer passo + teste real de todos os fluxos (tabela passou/falhou) | ✅ 139/139 numa rodada; PR #36 | docs/bot-e2e-matrix.md |
| 55c | Robô: oferta de mesa no restaurante depois da hospedagem (só esta combinação) | ✅ | matriz |
| 55d | Robô: horário de atendimento nas mensagens de entrada e saída | ✅ | matriz |
| 55e | Robô: data com dia da semana e feriado; lista de pessoas; paginação; botões de link; localização; resumo completo; código copiável; "Não, obrigado" | ✅ (atalhos "Hoje/Amanhã", reaproveitar estadia, menu por dados e dados de paginação ficaram de fora) | matriz |
| 55f | Figurinha com o logo da empresa no início da conversa (ligar/desligar, gerar de novo) | 🟡 PR #39 da lib | figurinha-conversa.png, figurinha-robo.png |
| 56 | Fontes do projeto: A (Fraunces + Space Grotesk) escolhida | ⏳ dono seleciona em Empresa → Marca; pacote da empresa aceitar o tema | fontes-landing.png |
| 57 | Pacote "Master": tirar ou renomear | ❓ | — |
| 58 | Três domínios (site, app, painel) | ❓ | — |
| 59 | Juntar o trabalho na `main` (aprovado) | ⏳ após a integração final | — |
| 60 | Merge dos PRs da lib #33–#41 (os #14–#18 já entraram) | ⏳ aprovado; #33 mergeado, demais em sequência | — |
| 61 | Auditoria completa de todas as telas pelas regras e relatório único | ⏳ ao final | — |

| 62 | Campo de mensagem das conversas sem borda quadrada | ✅ | — |
| 63 | Borda branca no foco dos campos de data (e campos compostos) | ✅ período e tags; demais na auditoria | — |
| 64 | Dashboard (início do painel) | ⏸ API pronta; tela pausada (foco no essencial) | — |
| 65 | Menu lateral em categorias, recolhível, com busca (Ctrl+K) | 🟡 | — |
| 66 | Papéis e permissões (matriz por área e ação, papéis personalizados) | ⏸ pausado (foco no essencial); desenho: tabelas staff_roles/staff_role_grants, capacidades área:ação derivando as 14 permissões atuais, só o dono altera papéis | — |
| 67 | Equipe: lista pelo §7, "Papel" no mesmo visual, avatar com iniciais | 🟡 (paginação no navegador; equipe ≤200) | equipe-*.png |
| 68 | Todos os campos com a mesma altura, borda, fundo e fonte (tokens de campo) | 🟡 parcial (multisseleção, hora e calendário na auditoria) | — |
| 69 | Selects e pop-ups abrindo dentro da tela (sem quebrar para a direita) | 🟡 painel medido; site falta abrir nos diálogos | select-borda-*.png |
| 72 | Exportar listas em CSV e Excel (todos do filtro ou só a página) e total de resultados | 🟡 Reservas, Pedidos, Clientes, Atividade; Documentos/Usuários/Novidades aguardam PR #40; Conversas precisa de lista paginada no servidor | exportar-*.png |
| 71 | Agenda em grade (unidades × dias), só visualização | ⏸ depois (decisão do dono) | tela-painel-agenda.jpg |
| 70 | Ficha do cliente: abas Reservas, Pedidos, Conversas e Documentos em lista §7; resumo completo; avatar com iniciais; filtro "Reserva" na lista | 🟡 abas Pedidos/Conversas/Documentos a conferir na tela | cliente-ficha-*.png |

## Achado na revisão

| # | Item | Status |
|---|---|---|
| R1 | Aba aberta antes de um build novo ficava em branco (chunks trocados) → recarrega uma vez | ✅ |
| R2 | Salvar produto com foto falhava em silêncio (URL da imagem relativa recusada pelo catálogo) | 🟡 |
| R3 | Tag ativa de Novidades com texto da mesma cor do fundo (SDK) | 🟡 app / ⏳ SDK |
| R4 | Capas de Novidades importadas apontando para a porta errada (falta `PUBLIC_BASE_URL` no import local) | ✅ dados corrigidos; documentar |
| R5 | Commits cruzados entre trabalhos paralelos: HEAD só compila quando Clientes/reserva de mesa forem commitados; journal de migrations com numeração a conferir | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R6 | Busca de Clientes com erro de SQL (42601) | ✅ suíte completa passa (528) |
| R7 | Testes de reserva/orçamento quebrados pela exigência de CPF (atualizar testes) | ✅ suíte completa passa (528) |
| R8 | Selects nativos ainda dentro dos SDKs (conversas: modelos, fluxos, documentos; produtos: formulário) | ⏳ PR geral nos SDKs |
| R9 | Painel sem componente de tooltip próprio (botões só de ícone usam só `aria-label`) | ⏳ |
| R10 | Contraste AA não medido por ferramenta, só no olho | ⏳ auditoria |
| R11 | URL assinada da foto do usuário expira em ~3 h e volta para a inicial até recarregar a lista | ⏳ |
| R12 | Bancos de teste extras criados durante o trabalho (reservada_test_avatar, reservada_guestcpf_test, reservada_007_test) | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R13 | Conversas de simulador soltas em números de teste | ⏳ limpar ao final |
| R15 | Servidor local sem PUBLIC_BASE_URL gerava links com a porta errada (4100) → reiniciado com a URL certa | ✅ |
| R16 | Afirmei que todos os fluxos do robô estavam testados sem ter testado os comandos globais no meio dos fluxos | ✅ matriz completa 139/139 numa rodada |
| R17 | Integração pendente: journal de migrations (0012–0015) e bun.lock fora de commit; tsc quebrado em arquivos em andamento; overlays de SDK em node_modules | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R18 | Lista de UF (27 itens) sem busca no seletor (§11 pede busca acima de ~8) | ⏳ |
| R19 | Sino: renovar a conexão em tempo real quando o token expira (hoje cai para atualização a cada 60 s) | ⏳ |
| R20 | Sino: silenciar por categoria depende de melhoria no SDK de notificações | ⏳ |
| R21 | Tabela de mídia do WhatsApp criada fora do journal de migrations (passar para migration Drizzle na integração) | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R22 | SDK grava todo arquivo do simulador como audio/ogg; customers-ui sem telefone na lista; customer-module sem busca por documento | ⏳ PR geral |
| R23 | Caixas de seleção de linha nativas (só com a cor do painel) | ⏳ |
| R24 | Tabelas da figurinha criadas fora do journal de migrations (passar para migration Drizzle na integração) | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R25 | Tokens de campo definidos em dois lugares (base.css e fieldTokens.css) — unificar na integração | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R26 | CLAUDE.md sendo reescrito por outra sessão a partir de base antiga — reconciliar na integração | ✅ integração (migrations 0000–0016, lockfile, tsc 0 erros, 528 testes) |
| R27 | Lista de termos proibidos tinha linha em branco (casava tudo) — corrigida; árvore atual limpa; 2 commits antigos da spec 004 citam termos no histórico (repo privado; publicar só com histórico novo) | ✅ / ℹ️ |
| R28 | Tema da empresa bloqueado pelo CSP (style inline) — trocado por folha construída | ✅ |
| R29 | Empresa importada depois do boot fica sem os fluxos do robô até reiniciar (criar os fluxos no import ou na primeira mensagem) | ⏳ |
| R30 | Simulador em staging: mídia enviada tenta baixar da Meta (erro 190) — usar o caminho de mídia de prévia | ⏳ |
| R31 | Teste do robô no staging deixou 8 pré-reservas pendentes e 31 avisos no sino; limpeza do teste agora cancela as reservas e marca os avisos criados na rodada. Limpar as 8 atuais aguarda ok do dono | ⏳ |
| R32 | Área do hóspede: login fica telefone + CPF por decisão do dono (2026-11-27); código pelo WhatsApp quando o número estiver ativo na Meta | ⏸ |
| R33 | Histórico da reserva sem antes/depois ("Reserva alterada" não diz o que mudou) — guardar diff no audit e mostrar | ⏳ |
| R34 | Documento: detectar CPF (11 dígitos) ou CNPJ (14) e formatar 000.000.000-00 / 00.000.000/0000-00 no site, painel e WhatsApp, inclusive na exibição mascarada; RG livre | ⏳ |
| R35 | Nome: normalizar (espaços, maiúscula por palavra, partículas da/de/do/dos/das/e minúsculas, apóstrofo) em todo cadastro; empresa guarda razão social (Receita) + nome fantasia, exibe o fantasia | ⏳ |
| R14 | Pré-reservas de teste do hóspede fictício no banco do cliente piloto (RES-ADS5R, RES-7298H…) | ⏳ limpar |
