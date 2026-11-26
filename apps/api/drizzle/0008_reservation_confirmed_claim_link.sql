-- Only the untouched seeded default (version 1, exact old text) gets the claim link; an edited text stays as the owner wrote it.
UPDATE "notification"."templates"
SET "body" = $new$Prontinho! 🎉 Seu pedido de reserva *{{reservationCode}}* foi anotado.

Nossa equipe confere a disponibilidade e te responde por aqui. A data só fica garantida depois da nossa confirmação.

Acompanhe sua reserva no site 👉 {{reservationClaimUrl}}$new$, "updated_at" = now()
WHERE "key" = 'bot.reservation_confirmed' AND "version" = 1
  AND "body" = $old$Prontinho! 🎉 Seu pedido de reserva *{{reservationCode}}* foi anotado.

Nossa equipe confere a disponibilidade e te responde por aqui. A data só fica garantida depois da nossa confirmação.$old$;
