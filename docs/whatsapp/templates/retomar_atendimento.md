# Modelo da Meta: `retomar_atendimento`

Modelo para a equipe reabrir **qualquer** conversa com a janela de 24 h fechada, mesmo quando o contato não tem reserva nem orçamento
(por exemplo, quem pediu "Falar com a equipe" e ficou em silêncio). Só a equipe envia, à mão, pelo botão "Enviar Template (HSM)" em Conversas.
Nada automático. Quem submete na Meta é o dono; o sistema **não** chama a API da Meta para criar modelos. Enquanto a Meta não aprovar, o painel não mostra a opção.

## Dados do modelo

| Campo | Valor |
|---|---|
| Nome | `retomar_atendimento` |
| Categoria | `UTILITY` (continuação de um atendimento que o próprio cliente abriu, sem oferta nem promoção) |
| Idioma | Português (BR), `pt_BR` |
| Tipo | Somente texto (sem cabeçalho, rodapé nem botões) |
| Variáveis | Nenhuma (funciona para contato sem nome) |

## Texto do corpo

```
Olá! Aqui é a nossa equipe de atendimento 🌿 Ficou uma conversa em aberto com a gente. Responda esta mensagem para continuarmos o seu atendimento.
```

O texto é o mesmo de `apps/api/src/modules/whatsapp/templates/reservationTemplates.ts` (`CONVERSATION_TEMPLATES`): mudou um, muda o outro, e o modelo precisa ser submetido de novo.

Se a Meta reclassificar como `MARKETING`, o envio continua funcionando, só com o preço de marketing por mensagem.
