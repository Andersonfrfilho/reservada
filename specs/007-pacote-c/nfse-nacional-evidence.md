# NFS-e nacional: evidência (2026-12-17)

Escopo, decisões, estados, rotas, CPF fiscal, riscos e pendências: ver a entrada "NFS-e nacional" em `CLAUDE.md`.

## Comandos e resultados reais
- `cd apps/api && bun --env-file=../../envs/env.test test src/test/legalPages.test.ts mailRenderer paymentWebhook reservationCharge guestAccountSelfService guestAccountTakeover approvedTemplates`: 222 pass, 1 fail (contagem de modelos de e-mail, corrigida para 34 + 21*3).
- `... test mailRenderer nfseNacional nfseNacionalAdapter`: 123 pass, 0 fail.
- `bun run typecheck` em apps/api, apps/frontend-site e apps/frontend-panel: sem erros.
- `apps/frontend-site`: `bun test`, 304 pass, 0 fail.
- Não há script de lint em `apps/api` nem na raiz; não rodado.
- Banco: contêiner Postgres privado descartável (removido ao fim). Nenhuma chamada de rede, nenhum certificado real.

## Não verificado
- Telas do painel e do site não foram abertas em navegador (só typecheck).
- Comportamento real do Sistema Nacional (lista de riscos em `CLAUDE.md`).

## Teste ponta a ponta em homologação, 2026-12-17

Revisor independente (não escreveu o código). Só homologação (produção restrita do Sistema Nacional); o ambiente de produção não foi usado em nenhum momento. Dados reais da empresa (CNPJ, nome, endereço) só no banco temporário; aqui ela é "empresa de teste". Certificado A1 real enviado pela rota do produto (`PUT /v1/company/certificate`), lido só em memória; senha nunca impressa nem gravada (conferido: 0 ocorrências da senha, do CPF do tomador e do CNPJ nos logs da API, no log do roteiro e na auditoria).

Ambiente: Postgres 17 em contêiner próprio (porta 5633, banco `reservada_e2e_test`), `env.dev` com `EMAIL_MODE=test` (e-mail capturado em `email_outbox`), `WHATSAPP_MODE=simulator`, bucket local em diretório temporário próprio, empresa de demonstração. Pagamento pelo `fakeStripe` dos testes (webhook `payment_intent.succeeded` assinado, rota real `POST /v1/webhooks/payments/stripe/:companyId`, worker real). Emissor = adaptador real `createNfseNacionalIssuer` com o transporte padrão do SDK `fiscal-provider` 0.10.0 (DPS versão 1.02 em homologação). Roteiro descartável (apagado ao fim) baseado em `nfseNacional.test.ts`, mais a API (`src/main.ts`) na porta 4633 para os links do e-mail e as telas.

Configuração (Empresa > Fiscal, pela API): homologação, IBGE 3129707, Simples opção 3, regApTribSN 1, cTribNac 090101, NBS 105011900, série 1, emissão automática ligada, próximo número da DPS 739524414 (pulado de propósito para não colidir com DPS de sondagens anteriores).

| # | Passo | Resultado |
|---|---|---|
| 1 | Certificado A1 pela rota do produto | 200, `status: valid` |
| 2 | Salvar Fiscal com `nextDpsNumber` maior | 200, `upcomingDpsNumber` 739524414 |
| 3 | Salvar com `nextDpsNumber` menor (5) | 400 `VALIDATION_FAILED` no campo `nextDpsNumber` ("só pode aumentar") |
| 4 | `POST /v1/company/fiscal-settings/test` | `ok: true`, "Conexão com o Sistema Nacional OK (homologacao)" |
| 5 | Reserva do site (hóspede fictício, CPF de teste do dono) + pagamento | CPF fiscal guardado (1 linha em `guest_fiscal_documents`); a linha da nota nasce no worker (baixa) e o job `issue_invoice` a leva de `pending` a `authorized` na 1ª tentativa |
| 6 | Nota autorizada | nº 4, DPS 739524414, ambiente `homologacao`, chave de acesso com 50 caracteres, com letras (`3129…3KT8`), guardada como texto |
| 7 | Bucket | PDF 14 425 bytes (`%PDF-`) e XML 10 478 bytes (`<NFSe`, `versao="1.02"`), chaves `tenants/<uuid>/invoices/<uuid>` |
| 8 | DANFSe | Logo da empresa de teste no canto (imagem 240x240 com máscara alfa) e barras/título na cor da empresa (#1b5e7a salva no tema); faixa "AMBIENTE DE PRODUÇÃO RESTRITA - SEM VALOR FISCAL". Print não guardado no repositório (traz o CNPJ real) |
| 9 | E-mail "nota emitida" | 1 por nota, assunto "[Teste] Nota fiscal nº 4 da reserva RES-…"; anexos por link assinado: PDF 200 `application/pdf` (`%PDF-`), XML 200 `application/xml`, logo 200; assinatura alterada 404 |
| 10 | Minha conta e painel | `GET .../guests/me/reservations/:code/invoices` 200 (autorizada, nº 4, PDF); `GET /v1/reservations/:id/invoices` 200 (autorizada, homologação). Na tela do site (1366 e 375) o bloco "Nota fiscal" lista as notas com a pílula da situação |
| 11 | Idempotência | Mesmo evento do webhook de novo + evento novo para o mesmo pagamento: continua 1 nota e 1 e-mail; `POST /v1/invoices/:id/reissue` numa autorizada = 409 `INVOICE_NOT_REISSUABLE` |
| 12 | Sem CPF | CPF fiscal apagado antes do pagamento: nota `needs_taker_document` ("Falta o CPF ou CNPJ de quem pagou."), DPS já reservada (739524415), nada enviado |
| 13 | Informar CPF | CPF de outra pessoa: 400 "O CPF não confere com o da sua conta."; CPF da conta: 200 `resumed: 1`, nota nº 5 autorizada na 1ª tentativa, mesma DPS |
| 14 | Cancelar (API) | Motivo curto: 400; motivo ≥15: 200, nota nº 4 `cancelled`; consulta no Sistema Nacional depois = `cancelled` |
| 15 | Cancelar (tela) | Nota nº 5 cancelada pelo diálogo do painel (dois passos): toast "Nota cancelada.", lista recarregada com "Cancelada", botão some |
| 16 | Nota em espera | Emissor forçado a falha de rede numa 3ª reserva: `pending`, "Aguardando nova tentativa…", job tentativa 1 de 6; o job foi adiado 3 h por SQL para a revisão de telas e o processo foi parado antes de vencer (essa DPS 739524416 nunca foi enviada) |

Auditoria gravada: `company.fiscal_settings_changed`, `company.fiscal_connection_tested`, `guest_account.fiscal_document_changed` (2), `invoice.cancelled` (2), `invoice.reissued` (1, a retomada pelo CPF). Nenhum log ERROR na API.

### Achados (não corrigidos, para o autor)
1. ALTO antes de produção (dado fiscal, não defeito de código): com o layout 1.02 o SDK manda o grupo IBS/CBS com `cIndOp` padrão **070101 ("Serviço de transporte de carga")**, `CST 000` e `cClassTrib 000001` quando a empresa deixa esses campos vazios (`fiscal-provider` `index.js`, montagem do `<IBSCBS>`); o DANFSe mostra "Indicador de operação: 070101 - Serviço de transporte de carga" numa hospedagem. E o NBS provisório 105011900 aparece no DANFSe como "Serviços de transporte rodoviário de carga…". Os dois precisam do código certo de hospedagem (contador) antes de produção; o padrão do SDK não devia ser um código de transporte.
2. BAIXO: o PDF guardado continua o da autorização depois do cancelamento (não diz "cancelada"); o painel e o site mostram "Cancelada", então só importa se o PDF for reenviado.
3. Não verificado: comportamento sob rejeição real do Sistema Nacional (nenhuma rejeição ocorreu) e o caminho de adoção por E0014/consulta da DPS (`findAccessKeyByDps`) contra o servidor real.

## Reteste com SDK 0.11.0 (2026-12-17)

Testador independente (não escreveu o código). Só homologação (produção restrita, `tpAmb` 2); produção nunca foi usada. Mesmo método da Parte A acima: Postgres 17 em contêiner próprio (porta 5841, banco `reservada_reteste_test`), `env.test` (`EMAIL_MODE=test`, e-mail capturado em `email_outbox`; bucket em memória do processo, `NODE_ENV=test`), pagamento pelo `fakeStripe` (webhook `payment_intent.succeeded` assinado na rota real, worker real), emissor = adaptador real `createNfseNacionalIssuer` com o transporte padrão do `fiscal-provider` **0.11.0** (TLS do servidor validado). Roteiro descartável `src/test/zzRetesteNfse.tmp.test.ts`, apagado ao fim; API exercitada pelo roteador em processo (porta 4441 só como `PUBLIC_BASE_URL` dos links). Certificado A1 real enviado por `PUT /v1/company/certificate` (`status: valid`); senha lida de arquivo, nunca impressa. Conferido por código: 0 ocorrências da senha, do CNPJ e da razão social no log do roteiro, nos resultados e na auditoria; nenhuma linha de log ERROR. Hóspedes com CPF fictício válido (`buildValidCpf`).

Configuração: homologação, IBGE 3129707, Simples opção 3, regApTribSN 1, cTribNac 090101, **NBS 103031100**, série 1, próximo DPS 739524600. Logo (240x240) e cor #1b5e7a salvos na marca.

**Códigos IBS/CBS (códigos de teste, não validados pelo contador).** Fonte: Anexo VIII oficial do CGNFS-e (`anexo_viii-tabela-correlacao-v01-02-00-20261026.xlsx`, gov.br/nfse, documentação técnica RTC), linha do item 09.01 da LC 116 com NBS 1.0303.11.00 ("hospedagem … com serviços diários de faxina"): `cIndOp` **030101**, `cClassTrib` **200048** ("Hotelaria, Parques de Diversão e Parques Temáticos"); CST **200** = 3 primeiros dígitos do `cClassTrib`. `030101` confere no Anexo VII v1.03.00 ("Serviço prestado fisicamente sobre a pessoa ou fruído presencialmente por pessoa física", local = estabelecimento do fornecedor). `indFinal` 1. A página do gov.br diz que o Anexo VIII é preliminar e que as regras de correlação não são aplicadas no piloto: **ser aceito aqui não prova que o código é o certo**. Havia um 2º candidato (CST 000 / `cClassTrib` 000001) que não precisou ser enviado.

| # | Passo | Resultado |
|---|---|---|
| 1 | Teste de conexão (`POST /v1/company/fiscal-settings/test`) | `ok: true`, "Conexão com o Sistema Nacional OK (homologacao)" |
| 2 | Cenário 1: quatro códigos (030101 / 200 / 200048 / indFinal 1), reserva paga | **Autorizada na 1ª tentativa**: nº 6, DPS 739524600, chave 50 caracteres com letras (`3129…TJR6`), job `issue_invoice` `done` 1 de 6. XML `versao="1.02"` com `<IBSCBS>`, `cIndOp` 030101, `CST` 200, `cClassTrib` 200048, `cNBS` 103031100. Nenhum erro devolvido pela Sefin |
| 3 | Cenário 2: chave "Enviar o grupo IBS/CBS" desligada (`ibscbs:false`), layout 1.02 | **Autorizada na 1ª tentativa**: nº 7, DPS 739524601 (`3129…9LU1`). A DPS que o SDK monta nesse caso (conferido offline com `buildNfseNacionalDps`) sai `versao="1.02"`, sem `<IBSCBS>`, com `cNBS` e `finNFSe`. Fecha o item "1.02 sem o grupo IBSCBS não foi enviado" do guia do SDK |
| 4 | Fila e sino | Uma linha por nota, job `done`; sino com "Pagamento recebido" (sem aviso de nota, como esperado) |
| 5 | Arquivos da nota nº 6 | XML 200 `application/xml` 10 592 bytes; PDF 200 `application/pdf` 11 494 bytes (`%PDF-`) |
| 6 | DANFSe com marca | Logo 240x240 com máscara alfa (`pdfimages`) + QR; legenda "AMBIENTE DE PRODUÇÃO RESTRITA - SEM VALOR FISCAL"; CST/`cClassTrib`/`cIndOp` impressos como "Cód. 200", "Cód. 200048", "Cód. 030101" (o SDK não tem descrição para eles); NBS 103031100 com a descrição de hospedagem; cTribNac 090101 "Hospedagem em hotéis…" |
| 7 | E-mail "nota emitida" | 1 por nota, assunto "[Teste] Nota fiscal nº 6 da reserva RES-…"; links assinados: logo 200 PNG, PDF 200 `%PDF-`, XML 200 `<?xml`; link alterado 404 |
| 8 | Minha conta / painel | `GET .../guests/me/reservations/:code/invoices` 200 (1 nota, autorizada, nº 6), PDF do hóspede 200; `GET /v1/reservations/:id/invoices` 200 (autorizada, homologação). Nenhuma das respostas traz o CPF. Telas não abertas em navegador neste reteste |
| 9 | Idempotência | Mesmo evento duas vezes + evento novo para o mesmo pagamento: continua 1 nota e 1 e-mail; `POST /v1/invoices/:id/reissue` na autorizada = 409 |
| 10 | Cancelar (`POST /v1/invoices/:id/cancel`) | Motivo curto: 400; motivo ≥15: 200, nota `cancelled` ("Nota cancelada."); consulta real na Sefin depois = `cancelled`; cancelar de novo = 409. Evento de cancelamento enviado com `pedRegEvento` 1.02 e aceito (fecha o "versão do evento não medida" do guia do SDK) |
| 11 | PDF depois do cancelamento | 200, 11 669 bytes, diferente do autorizado; texto contém o carimbo **CANCELADA** (em diagonal; o autorizado não tem) |
| 12 | XML depois do cancelamento | Hash SHA-256 igual ao do autorizado (`9eebef4c7dc23366…`): o XML guardado não mudou |
| 13 | Auditoria | `company.fiscal_settings_changed` (4), `company.fiscal_connection_tested`, `invoice.cancelled`; sem CPF nem CNPJ |

Resultado: tudo passou. Achados da Parte A: o 1 (padrão 070101 de transporte) está resolvido pelo SDK 0.11.0 (sem padrão) e pelo produto (códigos vindos de Empresa > Fiscal); o 2 (PDF cancelado sem carimbo) está resolvido. Continua não verificado: rejeição real da Sefin (nenhum dos dois cenários foi recusado) e a adoção por E0014.
