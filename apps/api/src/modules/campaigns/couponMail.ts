// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';

import type { EmailChannelDefinition } from './couponMail.types';
import type { CouponMail } from './campaignLeadFollowUp';
import { LOGO_ATTACHMENT_VARIABLE, MAIL_CATEGORY, MAIL_CHANNEL, MAIL_LOCALE, type MailTemplateKey } from '@/modules/mail/mail.constant';
import type { MailService } from '@/modules/mail/mail.service';
import { formatIsoDateBr } from '@/shared/time/dates';

// Same key family as the other guest mails (`mail.guest.*`, so the layout treats it as a guest mail). It moves into MAIL_TEMPLATE_KEY
// when the mail module is free to take it; until then the type of that union does not know it.
export const COUPON_TEMPLATE_KEY = 'mail.guest.campaign-coupon';
const BUTTON_LABEL = 'Reservar com desconto';

const SYSTEM_VARIABLES: EmailChannelDefinition['variables'] = [
  { name: 'logoHtml', required: true, example: '', description: 'Faixa do topo com a logo, o nome e a cor da empresa (HTML montado pelo sistema)' },
  { name: 'buttonHtml', required: false, example: '', description: 'Botão principal do e-mail, com o link certo; HTML montado pelo sistema' },
  { name: 'footerHtml', required: true, example: '', description: 'Rodapé com contato, endereço, WhatsApp, site, redes, aviso legal e a assinatura da plataforma (HTML montado pelo sistema)' },
  { name: LOGO_ATTACHMENT_VARIABLE, kind: 'attachment', required: false, example: '', description: 'Logo da empresa, embutida no e-mail' },
];

// The model is a versioned .html file; "restaurar padrão" in the editor brings it back, and `make mail-templates` saves it per company.
export function buildCouponMailDefinition(): EmailChannelDefinition {
  return {
    key: COUPON_TEMPLATE_KEY, channel: MAIL_CHANNEL, locale: MAIL_LOCALE, label: 'E-mail: cupom de desconto',
    description: 'Enviado a quem pediu o cupom pelo site, com o código e a validade.', subject: 'Seu cupom de {{discountPercent}}% de desconto',
    body: readFileSync(new URL('./templates/campaign-coupon.html', import.meta.url), 'utf8'),
    variables: [
      { name: 'tenantName', required: false, example: 'Pousada Exemplo', description: 'Nome do estabelecimento' },
      { name: 'guestFirstName', required: false, example: 'Maria', description: 'Primeiro nome de quem pediu (ou "você")' },
      { name: 'couponCode', required: false, example: 'BEMVINDO20', description: 'Código do cupom' },
      { name: 'discountPercent', required: false, example: '20', description: 'Percentual de desconto' },
      { name: 'validUntilText', required: false, example: 'Vale até 27/12/2026.', description: 'Até quando vale o cupom' },
      { name: 'termsText', required: false, example: 'Não cumulativo com outras promoções.', description: 'Condições da campanha' },
      ...SYSTEM_VARIABLES,
    ],
  };
}

// The coupon the visitor already saw on screen, by e-mail. The lead id is the recipient (see `createLeadRecipientResolver`) and the dedupe key,
// so a repeated request never queues a second message.
export function createCouponMailSender(mail: MailService): (coupon: CouponMail) => Promise<void> {
  return (coupon) => mail.send({
    tenantId: coupon.tenantId, recipientId: coupon.leadId, templateKey: COUPON_TEMPLATE_KEY as unknown as MailTemplateKey, category: MAIL_CATEGORY.GUEST,
    variables: {
      guestFirstName: coupon.name?.trim().split(/\s+/)[0] ?? 'você', couponCode: coupon.couponCode, discountPercent: String(coupon.discountPercent),
      validUntilText: coupon.validTo ? `Vale até ${formatIsoDateBr(coupon.validTo)}.` : '', termsText: coupon.terms,
    },
    buttons: [{ label: BUTTON_LABEL, url: mail.siteUrl('/') }], dedupeKey: `mail:${COUPON_TEMPLATE_KEY}:${coupon.leadId}`,
  });
}
