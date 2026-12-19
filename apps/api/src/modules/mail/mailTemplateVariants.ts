// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Guest-facing e-mail models also exist in the site's other languages (templates/<locale>/<file>.html); staff e-mails and the coupon (its lead has no language yet) stay Portuguese.
import { MAIL_TEMPLATE_KEY } from './mail.constant';
import type { TranslatedSiteLocale } from '@/shared/i18n/siteLocales';

type Subjects = Readonly<Record<TranslatedSiteLocale, string>>;

export const MAIL_VARIANT_SUBJECTS: Readonly<Record<string, Subjects>> = {
  [MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED]: { en: 'We received your reservation request {{reservationCode}}', es: 'Recibimos tu solicitud de reserva {{reservationCode}}', 'zh-CN': '我们已收到您的预订申请 {{reservationCode}}' },
  [MAIL_TEMPLATE_KEY.GUEST_ORDER_RECEIVED]: { en: 'We received your advance order {{orderCode}}', es: 'Recibimos tu pedido anticipado {{orderCode}}', 'zh-CN': '我们已收到您的预订餐点 {{orderCode}}' },
  [MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED]: { en: 'Reservation {{reservationCode}} confirmed', es: 'Reserva {{reservationCode}} confirmada', 'zh-CN': '预订 {{reservationCode}} 已确认' },
  [MAIL_TEMPLATE_KEY.GUEST_RESERVATION_RESCHEDULED]: { en: 'The date of reservation {{reservationCode}} has changed', es: 'La fecha de la reserva {{reservationCode}} cambió', 'zh-CN': '预订 {{reservationCode}} 的日期已更改' },
  [MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CANCELLED]: { en: 'About your reservation {{reservationCode}}', es: 'Sobre tu reserva {{reservationCode}}', 'zh-CN': '关于您的预订 {{reservationCode}}' },
  [MAIL_TEMPLATE_KEY.GUEST_HOLD_EXPIRED]: { en: 'The deadline for your reservation {{reservationCode}} has passed', es: 'Venció el plazo de tu reserva {{reservationCode}}', 'zh-CN': '您的预订 {{reservationCode}} 的保留期限已到' },
  [MAIL_TEMPLATE_KEY.GUEST_PAYMENT_CONFIRMING]: { en: 'Payment approved for reservation {{reservationCode}}: waiting to clear', es: 'Pago aprobado de la reserva {{reservationCode}}: a la espera de la compensación', 'zh-CN': '预订 {{reservationCode}} 的付款已批准，等待到账' },
  [MAIL_TEMPLATE_KEY.GUEST_PAYMENT_RECEIVED]: { en: 'Payment received for reservation {{reservationCode}}', es: 'Pago recibido de la reserva {{reservationCode}}', 'zh-CN': '已收到预订 {{reservationCode}} 的付款' },
  [MAIL_TEMPLATE_KEY.GUEST_INVOICE_ISSUED]: { en: 'Invoice no. {{invoiceNumber}} for reservation {{reservationCode}}', es: 'Factura n.º {{invoiceNumber}} de la reserva {{reservationCode}}', 'zh-CN': '预订 {{reservationCode}} 的发票 {{invoiceNumber}}' },
  [MAIL_TEMPLATE_KEY.GUEST_PAYMENT_REFUNDED]: { en: 'The payment for reservation {{reservationCode}} was refunded', es: 'Se reembolsó el pago de la reserva {{reservationCode}}', 'zh-CN': '预订 {{reservationCode}} 的付款已退还' },
  [MAIL_TEMPLATE_KEY.GUEST_PAYMENT_PENDING]: { en: 'Reservation {{reservationCode}}: {{chargeLabel}} of {{chargeAmount}} to pay', es: 'Reserva {{reservationCode}}: {{chargeLabel}} de {{chargeAmount}} por pagar', 'zh-CN': '预订 {{reservationCode}}：待付{{chargeLabel}} {{chargeAmount}}' },
  [MAIL_TEMPLATE_KEY.GUEST_BALANCE_DUE]: { en: 'Balance of reservation {{reservationCode}}: {{balanceAmount}} due {{balanceDueDate}}', es: 'Saldo de la reserva {{reservationCode}}: {{balanceAmount}} hasta el {{balanceDueDate}}', 'zh-CN': '预订 {{reservationCode}} 尾款：{{balanceAmount}}，截止 {{balanceDueDate}}' },
  [MAIL_TEMPLATE_KEY.GUEST_REMINDER]: { en: 'Your reservation {{reservationCode}} is coming up', es: 'Tu reserva {{reservationCode}} es muy pronto', 'zh-CN': '您的预订 {{reservationCode}} 即将开始' },
  [MAIL_TEMPLATE_KEY.GUEST_REVIEW_REQUEST]: { en: 'How was your stay, {{guestFirstName}}?', es: '¿Cómo fue tu estancia, {{guestFirstName}}?', 'zh-CN': '{{guestFirstName}}，您的住宿体验如何？' },
  [MAIL_TEMPLATE_KEY.GUEST_EMAIL_CONFIRMATION]: { en: 'Confirm your e-mail', es: 'Confirma tu correo', 'zh-CN': '请确认您的邮箱' },
  [MAIL_TEMPLATE_KEY.GUEST_PASSWORD_RESET]: { en: 'Password reset', es: 'Restablecimiento de contraseña', 'zh-CN': '重置密码' },
  [MAIL_TEMPLATE_KEY.GUEST_EMAIL_CHANGE_CONFIRMATION]: { en: 'Confirm your new e-mail', es: 'Confirma tu nuevo correo', 'zh-CN': '请确认您的新邮箱' },
  [MAIL_TEMPLATE_KEY.GUEST_EMAIL_CHANGED]: { en: 'Your e-mail was changed', es: 'Tu correo fue cambiado', 'zh-CN': '您的邮箱已更改' },
  [MAIL_TEMPLATE_KEY.GUEST_PHONE_CHANGED]: { en: 'Your phone number was changed', es: 'Tu teléfono fue cambiado', 'zh-CN': '您的手机号已更改' },
  [MAIL_TEMPLATE_KEY.GUEST_PASSWORD_CHANGED]: { en: 'Your password was changed', es: 'Tu contraseña fue cambiada', 'zh-CN': '您的密码已更改' },
  [MAIL_TEMPLATE_KEY.GUEST_PHONE_VERIFICATION_DECLINED]: { en: 'Someone used your number in an activation', es: 'Alguien usó tu número en una activación', 'zh-CN': '有人在激活中使用了您的手机号' },
  [MAIL_TEMPLATE_KEY.GUEST_GOOGLE_CALENDAR_RECONNECT]: { en: 'Reconnect your Google Calendar', es: 'Vuelve a conectar tu Google Calendar', 'zh-CN': '请重新连接您的 Google 日历' },
};
