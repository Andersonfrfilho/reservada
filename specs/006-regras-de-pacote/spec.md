# Spec 006 — Regras de pacote, espaços compartilhados, conteúdo rico e "Nossa história"

> Pedido do Anderson (2026-11-27), a partir do documento do cliente piloto com os pacotes reais. Produto genérico:
> nada da empresa entra aqui (nomes, preços, fotos e textos ficam no pacote da empresa, fora do git).
> 🤖 Modelo: desenho `opus` (esta nota); execução `sonnet`.

## Problema

Um pacote hoje é só nome, preço, texto livre de capacidade e notas. A empresa real precisa de:

1. Pacotes que só começam em certos dias (fim de semana fixo de sexta a domingo; eventos só de segunda a quinta), com
   horário de entrada/saída ou janela do evento, mínimo/máximo de pessoas, vagas de estacionamento e preço que muda
   pelo dia da semana (diária de segunda a quinta ≠ sexta a domingo) ou pelo perfil de ocupação (casal, casal com pet,
   casal com filhos). Na vitrine, "a partir de".
2. Pacotes diferentes que usam o **mesmo espaço físico**: a casa para hospedagem e a mesma casa para festa se bloqueiam;
   um evento de fim de semana na sede ocupa a sede e todos os chalés; um evento de dia de semana na sede não ocupa
   chalé nenhum.
3. Conteúdo rico por pacote (comodidades com ícone, inclusos, notas, galeria de fotos), editável no painel.
4. Uma página "Nossa história" no site, editável no painel; e o robô (FAQ por palavra-chave, sem IA) sabendo responder
   o que a história conta.

## Modelo de dados

### Regras e conteúdo do pacote — `attributes.details` do produto do catálogo (catalog-module)

O pacote continua sendo um produto do catálogo "Pacotes". Um atributo `details` (JSON) guarda, validado por zod
(`modules/catalog/packageDetails.schema.ts`) em toda escrita (painel, pacote da empresa):

```ts
details = {
  booking: {
    startWeekdays: number[];      // 0=domingo…6=sábado; vazio = qualquer dia
    nights: number | null;        // hospedagem de duração fixa (2 = sexta → domingo); null = o hóspede escolhe
    eventDays: number | null;     // evento de duração fixa em dias (3 = sexta a domingo); null = o hóspede escolhe
    checkInTime, checkOutTime: 'HH:MM' | null;   // hospedagem
    eventStartTime, eventEndTime: 'HH:MM' | null; // evento
    minGuests, maxGuests: number | null;          // maxGuests manda sobre o número do texto de capacidade
    parkingSpots: number | null;
  },
  pricing: {
    mode: 'fixed' | 'weekday' | 'profile';
    weekdayPrices: { weekdays: number[]; priceCents: number; label: string }[]; // preço por dia/noite pelo dia da semana
    profiles: { key: string; label: string; priceCents: number }[];             // perfil de ocupação
  },
  content: {
    amenities: { icon: string; label: string }[];  // ícone de uma lista fechada (AMENITY_ICONS)
    inclusions: string[];
    notes: { title: string; text: string }[];      // "Nota importante"
    gallery: string[];                             // URLs de fotos do próprio catálogo (/v1/public/product-images/:id)
  },
}
```

Pacote sem `details` (todos os anteriores) se comporta como hoje: qualquer dia, o hóspede escolhe as datas, preço único,
capacidade lida do texto. O editor genérico do `products-ui` preserva o JSON (o `AttributesEditor` faz ida e volta de
valores não texto); a edição amigável fica numa tela própria do painel ("Pacotes: regras e conteúdo").

### Espaços (recursos físicos) — tabelas do app

- `bookable_resources (id, tenant_id, key, name)` — espaço físico reservável (uma casa, a sede, cada chalé). `key` é a
  chave natural do pacote da empresa. **Não** é a "unidade" da spec 005 (sede/filial da empresa).
- `package_resources (tenant_id, package_id, resource_id, holds_checkout_day)` — o pacote ocupa estes espaços.
  `holds_checkout_day`: a hospedagem segura também o dia da saída (saída às 18h impede festa no mesmo dia).
- `reservation_resource_claims (reservation_id, tenant_id, resource_id, period daterange)` com
  `EXCLUDE USING gist (tenant_id WITH =, resource_id WITH =, period WITH &&)`.

Um gatilho `AFTER INSERT OR UPDATE` em `reservations` reescreve as linhas de ocupação da reserva: só reserva
`confirmed` com pacote ocupa (igual à `reservations_no_overlap`, que continua); período = hospedagem
`[entrada, saída)` (+1 dia com `holds_checkout_day`), evento `[início, fim + 1)`. Pacote sem espaço ligado ocupa um
espaço implícito com o id do próprio pacote — compatível com tudo o que já existe. A violação (23P01) sobe pela mesma
instrução e vira o 409 `RESERVATION_DATES_UNAVAILABLE` de sempre. Mudar os espaços de um pacote reaplica o gatilho às
reservas confirmadas dele na mesma transação: se a nova ligação conflitar, a mudança é recusada (409).

### Reserva

`reservations.price_option_key`, `price_option_label` (perfil escolhido) e `estimated_price_cents` (estimativa no momento
do pedido; o valor final continua confirmado pela equipe).

### "Nossa história"

`tenants.site_settings.about = { isEnabled, title, summary, body (markdown) }`. Site: `/nossa-historia`
(`MarkdownContent` do `content-ui`), link no topo e no rodapé quando ligado. Painel: Site → "Nossa história"
(`MarkdownEditor` do `content-ui`). O robô não lê a história: ela vira entradas da FAQ (palavras-chave + resposta
curta) no pacote da empresa.

## Regras (onde valem)

| Regra | Servidor (`ReservationsService`) | Site | Robô | Painel |
|---|---|---|---|---|
| Dia de início permitido | recusa 400 | calendário só deixa escolher os dias de início | pacote fora da data não aparece; data errada é recusada na pergunta | recusa (mesma mensagem) |
| Duração fixa | ajusta a saída/fim | escolher o início fecha a faixa | ajusta e mostra no resumo | ajusta |
| Mín./máx. de pessoas | recusa 400 | aviso no campo | pacote que não comporta não aparece | recusa |
| Espaços compartilhados | **banco** (exclusão) | dias ocupados riscados (ocupação de todos os espaços do pacote) | pacote ocupado não aparece | 409 ao confirmar |
| Perfil de ocupação | grava perfil e estimativa | escolha no pedido | pergunta "Qual opção?" | mostra no detalhe |
| Preço por dia da semana | estimativa = soma das diárias | "a partir de" + tabela | "a partir de" + tabela | — |

Horários (entrada/saída, janela do evento) aparecem no detalhe do site, no resumo do pedido e no resumo do robô.

## Pacote da empresa (`tenant-pack/v1`, compatível)

- `tenant.json`: `resources: [{ key, name }]`, `siteSettings.about`.
- `packages.json`: por pacote, `details` (como acima, com `content.galleryFiles` = caminhos em `photos/` no lugar de
  URLs), `resources: string[]` (chaves) e `holdsCheckoutDay`.
- Importação idempotente: espaço por `key`. O pacote é dono das fotos dos pacotes: capa e galeria seguem a lista (iguais por bytes ficam; a que saiu é tirada e apagada, contada como `removido`).

## Fora do escopo / lacunas de SDK

- `products-ui` não tem espaço para campos do produto no próprio formulário nem galeria (uma foto por produto); por isso
  a tela própria. Proposta geral para o SDK: slot `renderProductExtras(product)` no formulário e `images[]` no
  `catalog-module` (PR no SDK, sem merge).
- Preço/perfil não muda pagamento (fora do escopo contratado): estimativa só informativa.
