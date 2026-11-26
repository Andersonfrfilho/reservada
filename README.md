# reservada

Atendimento por WhatsApp e agenda de reservas para hospedagem rural, restaurante e locação de espaço
para eventos. Produto da Ada Technology, irmão do `comandada`.

**Primeiro cliente:** Sítio da Véinha (Ibiraci-MG), https://www.sitiodaveinha.com.br/

## O que faz (fase 1)

- Robô no WhatsApp (API oficial da Meta) faz o primeiro atendimento, qualifica o contato e
  entrega ao atendente humano quando precisa.
- Agenda única de unidades (casa, chalés, espaço de eventos) que impede reserva duplicada no banco.
- Pré-reserva com sinal por Pix; a reserva só confirma com o pagamento conferido.
- Painel para o dono ver agenda, reservas e conversas, e assumir o atendimento.

Fora da fase 1: Booking/Airbnb, nota fiscal, Instagram, site. Ver `specs/001-atendimento-e-reservas/spec.md`.

## Specs

| Spec | Situação |
|---|---|
| [001 — Atendimento e reservas](specs/001-atendimento-e-reservas/spec.md) | Desenho dos Pacotes B e C, com perguntas abertas |
| [002 — Pacote A](specs/002-pacote-a/spec.md) | Implementada; versão de testes local pronta |
| [003 — Migração para os SDKs](specs/003-migracao-sdks/plan.md) | Implementada até a T4.2 (revisão aprovada); falta T4.3 (staging) |

## Rodar local

```bash
make install && make dev && make api
```

Painel: http://localhost:4100/painel · Site: http://localhost:4100/reservas · Docs da API: http://localhost:4100/v1/docs
