# Modelo da Meta: `reserva_prereserva_expirada`

Aviso enviado ao hóspede quando o prazo da pré-reserva paga termina e as datas voltam a ficar livres. Só sai fora da janela de 24 h
(dentro dela vai o texto editável do robô, em Robô → Textos). Quem submete na Meta é o dono; o sistema **não** chama a API da Meta para criar modelos.

## Dados do modelo

| Campo | Valor |
|---|---|
| Nome | `reserva_prereserva_expirada` (igual nas quatro línguas; o sistema envia por nome + idioma) |
| Categoria | `UTILITY` (aviso sobre uma reserva em andamento, sem oferta nem promoção) |
| Tipo | Somente texto (sem cabeçalho nem rodapé) |
| Variáveis | Posicionais `{{1}}` e `{{2}}`, na ordem abaixo |
| Botões | Nenhum. O convite para reservar de novo é pedir que a pessoa responda a mensagem, o que abre a janela de 24 h. |

Variáveis (iguais nos quatro idiomas):

| Variável | Significado | Exemplo (fictício) |
|---|---|---|
| `{{1}}` | Primeiro nome do hóspede | Maria |
| `{{2}}` | Código da reserva | RS-4821 |

Por que sem botão: botão de resposta rápida ou de URL é opcional, e a Meta pode reclassificar como `MARKETING` um aviso com chamada para ação.
Se quiser um botão mesmo assim, o limite é de 3 botões de resposta rápida, cada um com até 25 caracteres, ou 1 botão de URL com até 25 caracteres
(URL fixa do site da empresa, sem variável); fica por conta do dono, e o sistema só preenche o corpo.

## Idiomas (submeter os quatro)

O sistema escolhe o idioma pelo idioma do contato (o do site quando ele reservou); idioma desconhecido cai em português.

| Idioma na Meta | Código | Texto do corpo |
|---|---|---|
| Português (BR) | `pt_BR` | Oi, {{1}}! O prazo da sua pré-reserva *{{2}}* terminou e as datas voltaram a ficar livres. Se ainda quiser, responda esta mensagem que te ajudamos a reservar de novo. |
| Inglês (EUA) | `en_US` | Hi, {{1}}! The deadline for your pre-reservation *{{2}}* has passed and the dates are available again. If you still want them, reply to this message and we will help you book again. |
| Espanhol | `es` | ¡Hola, {{1}}! Venció el plazo de tu prerreserva *{{2}}* y las fechas volvieron a quedar libres. Si todavía las quieres, responde este mensaje y te ayudamos a reservar de nuevo. |
| Chinês (simplificado) | `zh_CN` | 您好，{{1}}！您的预订 *{{2}}* 的保留期限已到，日期已重新开放。如果您仍想预订，请回复此消息，我们来帮您重新预订。 |

Os textos são os mesmos de `apps/api/src/modules/whatsapp/templates/reservationTemplates.ts` (`HOLD_EXPIRED_VARIANTS`): mudou um, muda o outro, e o modelo precisa ser submetido de novo.

## Valores de exemplo para a Meta pedir na submissão

A Meta exige um exemplo por variável. Use sempre dados inventados:

- `{{1}}` = `Maria`
- `{{2}}` = `RS-4821`

## Passo a passo no Meta Business Manager

1. Entre em business.facebook.com com a conta que administra o WhatsApp da empresa e abra **WhatsApp Manager** (Gerenciador do WhatsApp) da conta certa (a do número da empresa).
2. Menu **Ferramentas da conta** → **Modelos de mensagem** → **Criar modelo**.
3. Categoria: **Utilidade** (`UTILITY`).
4. Nome: `reserva_prereserva_expirada` (minúsculas e sublinhado, exatamente assim).
5. Idioma: **Português (BR)**.
6. Cabeçalho, rodapé e botões: deixar vazios.
7. Corpo: colar o texto em português da tabela acima. Os marcadores `{{1}}` e `{{2}}` ficam como estão.
8. Em **Exemplos de variáveis**, preencher `{{1}}` = `Maria` e `{{2}}` = `RS-4821`.
9. **Enviar** para análise. A Meta costuma responder em minutos; a aprovação aparece em **Aprovado**. Se vier **Rejeitado** ou reclassificado para `MARKETING`, ler o motivo, remover qualquer convite promocional do texto e reenviar.
10. Repetir os passos 2 a 9 para os outros três idiomas, usando o **mesmo nome** e escolhendo o idioma (English (US), Spanish, Chinese (CHN)) com o texto correspondente. Para isso, no modelo já aprovado use **Adicionar idioma** em vez de criar outro.
11. Conferir em **Modelos de mensagem** que as quatro versões estão **Aprovado** com a categoria **Utilidade**.
12. Avisar a equipe técnica: o envio fora da janela só acontece quando o modelo aparece como aprovado na conta; sem a aprovação, o hóspede recebe apenas o e-mail.

## Limites e cuidados

- Corpo: até 1024 caracteres (o texto acima tem menos de 250).
- Sem variável no início nem no fim do corpo, e sem duas variáveis coladas (regra da Meta): os textos acima respeitam isso.
- Texto aprovado não se edita no lugar: para mudar, criar versão nova e aprovar de novo.
- O custo é cobrado pela Meta por mensagem de utilidade entregue fora da janela.
