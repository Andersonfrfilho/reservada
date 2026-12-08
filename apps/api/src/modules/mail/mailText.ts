// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The words the system itself puts in an e-mail (summary card, footer, buttons, dates): the guest's language; staff e-mails stay Portuguese.
import { DEFAULT_SITE_LOCALE, isSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';
import { WEEKDAY_NAMES, formatIsoDateBr, weekdayOf } from '@/shared/time/dates';

export type MailPillKey = 'waiting' | 'confirming' | 'confirmed' | 'changed' | 'cancelled' | 'expired' | 'refunded' | 'balanceDue' | 'paymentReceived';
export type MailCancelledStatus = 'cancelled' | 'refused';

export type MailTexts = {
  readonly summary: {
    readonly title: string; readonly staffTitle: string; readonly visit: string; readonly eventOn: string; readonly occasion: string; readonly reservation: string; readonly guest: string;
    readonly package: string; readonly before: string; readonly now: string; readonly dates: string; readonly people: string; readonly addons: string;
    readonly phone: string; readonly email: string; readonly channel: string; readonly estimate: string; readonly notes: string;
    readonly onePerson: string; readonly manyPeople: string;
    readonly orderTitle: string; readonly order: string; readonly when: string; readonly dishes: string; readonly total: string;
    readonly paid: string; readonly dueNow: string; readonly balance: string; readonly paidInFull: string; readonly payUntil: string; readonly balanceDueOn: string;
    // Under "amount paid" when the card was split: {count} installments, no interest.
    readonly installments: string;
  };
  // The line under the account button: invites to create the account (or to enter it) and says what gets linked; {code} is the reservation or order code.
  readonly accountInvite: { readonly createReservation: string; readonly enterReservation: string; readonly linkReservation: string; readonly createOrder: string; readonly enterOrder: string; readonly setPassword: string };
  readonly pills: Readonly<Record<MailPillKey, string>>;
  readonly footer: {
    readonly guest: string; readonly account: string; readonly staff: string; readonly rights: string; readonly platformPrefix: string; readonly platformSuffix: string; readonly route: string; readonly rawLinkCaption: string;
  };
  readonly reservationFallback: string;
  readonly friendFallback: string;
  readonly at: string;
  readonly cancelled: Readonly<Record<MailCancelledStatus, { readonly label: string; readonly title: string; readonly text: string }>>;
  // Added after the cancellation text when the team approved a refund: `{amount}` is the amount going back by the same payment method.
  readonly cancelledRefund: string;
  readonly validUntil: string;
  readonly priceFrom: string;
  readonly duration: { readonly hours: string; readonly oneHour: string; readonly minutes: string };
  readonly buttons: Readonly<Record<string, string>>;
};

const PORTUGUESE: MailTexts = {
  summary: {
    title: 'Resumo da reserva', staffTitle: 'Reserva', visit: 'Visita', eventOn: 'Evento em', occasion: 'Ocasião', reservation: 'Reserva', guest: 'Hóspede', package: 'Pacote', before: 'Antes', now: 'Agora',
    dates: 'Datas', people: 'Pessoas', addons: 'Opcionais', phone: 'Telefone', email: 'E-mail', channel: 'Canal', estimate: 'Valor estimado', notes: 'Observação', onePerson: '1 pessoa', manyPeople: '{count} pessoas',
    orderTitle: 'Resumo do pedido', order: 'Pedido', when: 'Quando', dishes: 'Pratos', total: 'Total',
    paid: 'Valor pago', dueNow: 'A pagar agora', balance: 'Saldo restante', paidInFull: 'Nada, a reserva está paga', payUntil: 'até {date}', balanceDueOn: 'vence em {date}', installments: 'no cartão, em {count}x sem juros',
  },
  accountInvite: {
    createReservation: 'Crie sua conta com este e-mail e a reserva {code} fica ligada a ela, junto de tudo o que você reservar depois.',
    enterReservation: 'Acesse a sua área do hóspede para acompanhar a reserva {code} e tudo o que você reservar.',
    linkReservation: 'Entre na sua área do hóspede e a reserva {code} fica ligada à sua conta.',
    createOrder: 'Crie sua conta com este e-mail para acompanhar o pedido {code} e tudo o que você reservar, em um só lugar.',
    enterOrder: 'Acesse a sua área do hóspede para acompanhar o pedido {code} e tudo o que você reservar.',
    setPassword: 'Crie sua senha para acessar a reserva {code} na sua área do hóspede. O link vale por 72 horas e só pode ser usado uma vez; depois, peça um novo na tela de entrar.',
  },
  pills: { waiting: 'Aguardando confirmação', confirming: 'Em confirmação', confirmed: 'Confirmada', changed: 'Data alterada', cancelled: 'Cancelada', expired: 'Prazo encerrado', refunded: 'Pagamento estornado', balanceDue: 'Saldo a pagar', paymentReceived: 'Pagamento recebido' },
  footer: {
    guest: 'Você recebeu este e-mail por causa de uma reserva ou pedido feito no site ou no WhatsApp.',
    account: 'Você recebeu este e-mail porque alguém usou o seu endereço na conta do site.',
    staff: 'Aviso interno: você recebe por ser dono ou gerente. Não responda a este e-mail com dados de clientes.',
    rights: 'Todos os direitos reservados.', platformPrefix: 'Plataforma Reservada — uma solução ', platformSuffix: '', route: 'Como chegar',
    rawLinkCaption: 'Se o botão não abrir, copie e cole este endereço no navegador:',
  },
  reservationFallback: 'Reserva', friendFallback: 'você', at: 'às',
  cancelled: {
    cancelled: { label: 'Cancelada', title: 'Sua reserva foi cancelada', text: 'Sua reserva foi cancelada.' },
    refused: { label: 'Recusada', title: 'Não foi possível confirmar sua reserva', text: 'Infelizmente não temos disponibilidade para as datas pedidas.' },
  },
  cancelledRefund: 'A devolução de {amount} será feita pela mesma forma de pagamento. O prazo para o valor aparecer depende do banco ou do cartão.',
  validUntil: 'Vale até {date}.', priceFrom: 'a partir de {price}',
  duration: { hours: '{count} horas', oneHour: '1 hora', minutes: '{count} minutos' },
  buttons: {},
};

const ENGLISH: MailTexts = {
  summary: {
    title: 'Reservation summary', staffTitle: 'Reservation', visit: 'Visit', eventOn: 'Event on', occasion: 'Occasion', reservation: 'Reservation', guest: 'Guest', package: 'Package', before: 'Before', now: 'Now',
    dates: 'Dates', people: 'Guests', addons: 'Extras', phone: 'Phone', email: 'E-mail', channel: 'Channel', estimate: 'Estimated price', notes: 'Notes', onePerson: '1 guest', manyPeople: '{count} guests',
    orderTitle: 'Order summary', order: 'Order', when: 'When', dishes: 'Dishes', total: 'Total',
    paid: 'Amount paid', dueNow: 'To pay now', balance: 'Balance left', paidInFull: 'Nothing, the reservation is paid', payUntil: 'by {date}', balanceDueOn: 'due on {date}', installments: 'on the card, in {count} interest-free installments',
  },
  accountInvite: {
    createReservation: 'Create your account with this e-mail and reservation {code} will be linked to it, along with everything you book later.',
    enterReservation: 'Open your guest area to follow reservation {code} and everything you book.',
    linkReservation: 'Sign in to your guest area and reservation {code} will be linked to your account.',
    createOrder: 'Create your account with this e-mail to follow order {code} and everything you book, in one place.',
    enterOrder: 'Open your guest area to follow order {code} and everything you book.',
    setPassword: 'Create your password to see reservation {code} in your guest area. The link works for 72 hours and only once; after that, ask for a new one on the sign-in screen.',
  },
  pills: { waiting: 'Awaiting confirmation', confirming: 'Being confirmed', confirmed: 'Confirmed', changed: 'Date changed', cancelled: 'Cancelled', expired: 'Deadline passed', refunded: 'Payment refunded', balanceDue: 'Balance due', paymentReceived: 'Payment received' },
  footer: {
    guest: 'You received this e-mail because of a reservation or request made on the website or on WhatsApp.',
    account: 'You received this e-mail because someone used your address on the website account.',
    staff: PORTUGUESE.footer.staff, rights: 'All rights reserved.', platformPrefix: 'Reservada platform — a solution by ', platformSuffix: '', route: 'Get directions',
    rawLinkCaption: 'If the button does not open, copy and paste this address into your browser:',
  },
  reservationFallback: 'Reservation', friendFallback: 'friend', at: 'at',
  cancelled: {
    cancelled: { label: 'Cancelled', title: 'Your reservation was cancelled', text: 'Your reservation was cancelled.' },
    refused: { label: 'Declined', title: 'We could not confirm your reservation', text: 'Unfortunately we have no availability for the dates requested.' },
  },
  cancelledRefund: 'The refund of {amount} will go back through the same payment method. How long it takes to show up depends on your bank or card.',
  validUntil: 'Valid until {date}.', priceFrom: 'from {price}',
  duration: { hours: '{count} hours', oneHour: '1 hour', minutes: '{count} minutes' },
  buttons: {
    'Como chegar': 'Get directions', 'Adicionar ao Google Agenda': 'Add to Google Calendar', 'Adicionar ao Outlook': 'Add to Outlook', 'Avaliar a estadia': 'Review your stay', 'Ver minha conta': 'View my account', 'Reservar novamente': 'Book again', 'Confirmar meu e-mail': 'Confirm my e-mail', 'Criar uma nova senha': 'Create a new password',
    'Confirmar novo e-mail': 'Confirm new e-mail', 'Ir para o site': 'Go to the website', 'Reservar com desconto': 'Book with a discount', 'Criar minha conta': 'Create my account', 'Acessar minha área': 'Open my guest area', 'Criar minha senha': 'Create my password',
  },
};

const SPANISH: MailTexts = {
  summary: {
    title: 'Resumen de la reserva', staffTitle: 'Reserva', visit: 'Visita', eventOn: 'Evento el', occasion: 'Ocasión', reservation: 'Reserva', guest: 'Huésped', package: 'Paquete', before: 'Antes', now: 'Ahora',
    dates: 'Fechas', people: 'Personas', addons: 'Extras', phone: 'Teléfono', email: 'Correo', channel: 'Canal', estimate: 'Valor estimado', notes: 'Observación', onePerson: '1 persona', manyPeople: '{count} personas',
    orderTitle: 'Resumen del pedido', order: 'Pedido', when: 'Cuándo', dishes: 'Platos', total: 'Total',
    paid: 'Importe pagado', dueNow: 'A pagar ahora', balance: 'Saldo restante', paidInFull: 'Nada, la reserva está pagada', payUntil: 'hasta {date}', balanceDueOn: 'vence el {date}', installments: 'con tarjeta, en {count} cuotas sin interés',
  },
  accountInvite: {
    createReservation: 'Crea tu cuenta con este correo y la reserva {code} quedará vinculada a ella, junto con todo lo que reserves después.',
    enterReservation: 'Entra en tu área de huésped para seguir la reserva {code} y todo lo que reserves.',
    linkReservation: 'Entra en tu área de huésped y la reserva {code} quedará vinculada a tu cuenta.',
    createOrder: 'Crea tu cuenta con este correo para seguir el pedido {code} y todo lo que reserves, en un solo lugar.',
    enterOrder: 'Entra en tu área de huésped para seguir el pedido {code} y todo lo que reserves.',
    setPassword: 'Crea tu contraseña para ver la reserva {code} en tu área de huésped. El enlace vale 72 horas y solo se puede usar una vez; después, pide uno nuevo en la pantalla de entrada.',
  },
  pills: { waiting: 'Pendiente de confirmación', confirming: 'En confirmación', confirmed: 'Confirmada', changed: 'Fecha cambiada', cancelled: 'Cancelada', expired: 'Plazo vencido', refunded: 'Pago reembolsado', balanceDue: 'Saldo pendiente', paymentReceived: 'Pago recibido' },
  footer: {
    guest: 'Recibes este correo por una reserva o solicitud hecha en la web o por WhatsApp.',
    account: 'Recibes este correo porque alguien usó tu dirección en la cuenta de la web.',
    staff: PORTUGUESE.footer.staff, rights: 'Todos los derechos reservados.', platformPrefix: 'Plataforma Reservada — una solución de ', platformSuffix: '', route: 'Cómo llegar',
    rawLinkCaption: 'Si el botón no se abre, copia y pega esta dirección en tu navegador:',
  },
  reservationFallback: 'Reserva', friendFallback: 'amigo', at: 'a las',
  cancelled: {
    cancelled: { label: 'Cancelada', title: 'Tu reserva fue cancelada', text: 'Tu reserva fue cancelada.' },
    refused: { label: 'Rechazada', title: 'No pudimos confirmar tu reserva', text: 'Lamentablemente no tenemos disponibilidad para las fechas solicitadas.' },
  },
  cancelledRefund: 'La devolución de {amount} se hará por la misma forma de pago. El plazo para verla depende de tu banco o tarjeta.',
  validUntil: 'Válido hasta el {date}.', priceFrom: 'desde {price}',
  duration: { hours: '{count} horas', oneHour: '1 hora', minutes: '{count} minutos' },
  buttons: {
    'Como chegar': 'Cómo llegar', 'Adicionar ao Google Agenda': 'Añadir a Google Calendar', 'Adicionar ao Outlook': 'Añadir a Outlook', 'Avaliar a estadia': 'Valorar tu estancia', 'Ver minha conta': 'Ver mi cuenta', 'Reservar novamente': 'Reservar de nuevo', 'Confirmar meu e-mail': 'Confirmar mi correo', 'Criar uma nova senha': 'Crear una contraseña nueva',
    'Confirmar novo e-mail': 'Confirmar el nuevo correo', 'Ir para o site': 'Ir a la web', 'Reservar com desconto': 'Reservar con descuento', 'Criar minha conta': 'Crear mi cuenta', 'Acessar minha área': 'Entrar en mi área', 'Criar minha senha': 'Crear mi contraseña',
  },
};

const CHINESE: MailTexts = {
  summary: {
    title: '预订摘要', staffTitle: '预订', visit: '参观', eventOn: '活动日期', occasion: '场合', reservation: '预订', guest: '住客', package: '套餐', before: '原日期', now: '现日期',
    dates: '日期', people: '人数', addons: '附加项目', phone: '电话', email: '电子邮件', channel: '渠道', estimate: '预估价格', notes: '备注', onePerson: '1 人', manyPeople: '{count} 人',
    orderTitle: '订餐摘要', order: '订餐', when: '时间', dishes: '菜品', total: '合计',
    paid: '已付金额', dueNow: '现在应付', balance: '剩余尾款', paidInFull: '无，预订已付清', payUntil: '请于 {date} 前支付', balanceDueOn: '{date} 到期', installments: '信用卡，分 {count} 期免息',
  },
  accountInvite: {
    createReservation: '使用此邮箱创建账户，预订 {code} 将自动关联到账户，之后的预订也都在这里。',
    enterReservation: '进入您的住客专区，跟进预订 {code} 和您的所有预订。',
    linkReservation: '登录您的住客专区，预订 {code} 将关联到您的账户。',
    createOrder: '使用此邮箱创建账户，即可在同一处跟进订餐 {code} 和您的所有预订。',
    enterOrder: '进入您的住客专区，跟进订餐 {code} 和您的所有预订。',
    setPassword: '创建密码，即可在住客专区查看预订 {code}。链接有效期 72 小时，仅可使用一次；过期后请在登录页面申请新链接。',
  },
  pills: { waiting: '等待确认', confirming: '确认中', confirmed: '已确认', changed: '日期已更改', cancelled: '已取消', expired: '已逾期', refunded: '付款已退还', balanceDue: '待付尾款', paymentReceived: '已收到付款' },
  footer: {
    guest: '您收到这封邮件，是因为您通过网站或 WhatsApp 提交了预订或申请。',
    account: '您收到这封邮件，是因为有人在网站账户中使用了您的邮箱地址。',
    staff: PORTUGUESE.footer.staff, rights: '保留所有权利。', platformPrefix: 'Reservada 平台，由 ', platformSuffix: ' 提供', route: '查看路线',
    rawLinkCaption: '如果按钮无法打开，请将此地址复制并粘贴到浏览器中：',
  },
  reservationFallback: '预订', friendFallback: '朋友', at: '',
  cancelled: {
    cancelled: { label: '已取消', title: '您的预订已取消', text: '您的预订已取消。' },
    refused: { label: '已婉拒', title: '我们无法确认您的预订', text: '很抱歉，您所选的日期已无空位。' },
  },
  cancelledRefund: '{amount} 将原路退回。到账时间取决于您的银行或银行卡。',
  validUntil: '有效期至 {date}。', priceFrom: '{price} 起',
  duration: { hours: '{count} 小时', oneHour: '1 小时', minutes: '{count} 分钟' },
  buttons: {
    'Como chegar': '查看路线', 'Adicionar ao Google Agenda': '添加到 Google 日历', 'Adicionar ao Outlook': '添加到 Outlook', 'Avaliar a estadia': '评价您的住宿', 'Ver minha conta': '查看我的账户', 'Reservar novamente': '重新预订', 'Confirmar meu e-mail': '确认我的邮箱', 'Criar uma nova senha': '创建新密码',
    'Confirmar novo e-mail': '确认新邮箱', 'Ir para o site': '前往网站', 'Reservar com desconto': '享折扣预订', 'Criar minha conta': '创建我的账户', 'Acessar minha área': '进入我的专区', 'Criar minha senha': '创建我的密码',
  },
};

const TEXTS: Readonly<Record<SiteLocale, MailTexts>> = { 'pt-BR': PORTUGUESE, en: ENGLISH, es: SPANISH, 'zh-CN': CHINESE };

// Whatever the row carries (a stored `locale` column is free text): unknown means Portuguese.
export function toMailLocale(value: string | null | undefined): SiteLocale {
  return isSiteLocale(value) ? value : DEFAULT_SITE_LOCALE;
}

export function mailTextsOf(locale: SiteLocale | undefined): MailTexts {
  return TEXTS[locale ?? DEFAULT_SITE_LOCALE];
}

function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name] ?? ''));
}

export function describeAccountInvite(params: { readonly kind: 'reservation' | 'order'; readonly hasAccount: boolean; readonly isLinked?: boolean | undefined; readonly code: string; readonly locale: SiteLocale | undefined }): string {
  const { accountInvite } = mailTextsOf(params.locale);
  if (params.kind === 'reservation' && params.hasAccount && params.isLinked === false) return fill(accountInvite.linkReservation, { code: params.code });
  const key = `${params.hasAccount ? 'enter' : 'create'}${params.kind === 'reservation' ? 'Reservation' : 'Order'}` as keyof MailTexts['accountInvite'];
  return fill(accountInvite[key], { code: params.code });
}

export function describePeople(params: { readonly count: string; readonly locale: SiteLocale | undefined }): string {
  const { summary } = mailTextsOf(params.locale);
  return params.count === '1' ? summary.onePerson : fill(summary.manyPeople, { count: params.count });
}

// Button labels are written in Portuguese where the e-mail is built; the guest sees the same words in their language.
export function localizeButtonLabel(params: { readonly label: string; readonly locale: SiteLocale | undefined }): string {
  return mailTextsOf(params.locale).buttons[params.label] ?? params.label;
}

export function describeDuration(params: { readonly seconds: number; readonly locale: string | null | undefined }): string {
  const { duration } = mailTextsOf(toMailLocale(params.locale));
  if (params.seconds >= 3600 * 2) return fill(duration.hours, { count: Math.round(params.seconds / 3600) });
  if (params.seconds >= 3600) return duration.oneHour;
  return fill(duration.minutes, { count: Math.round(params.seconds / 60) });
}

export function describePriceFrom(params: { readonly price: string; readonly locale: SiteLocale | undefined }): string {
  return fill(mailTextsOf(params.locale).priceFrom, { price: params.price });
}

export function describeValidUntil(params: { readonly isoDate: string; readonly locale: SiteLocale | undefined }): string {
  return fill(mailTextsOf(params.locale).validUntil, { date: describeLongDate(params) });
}

const INTL_LOCALE: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'pt-BR', en: 'en-US', es: 'es-ES', 'zh-CN': 'zh-CN' };

function describeLongDate(params: { readonly isoDate: string; readonly locale: SiteLocale | undefined }): string {
  const locale = params.locale ?? DEFAULT_SITE_LOCALE;
  if (locale === DEFAULT_SITE_LOCALE) return formatIsoDateBr(params.isoDate);
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${params.isoDate}T00:00:00Z`));
}

// "sáb, 12/12/2026" in Portuguese; elsewhere the weekday and a spelled-out month (never 12/11 vs 11/12): "Sat, Dec 12, 2026".
export function describeDay(params: { readonly isoDate: string; readonly locale: SiteLocale | undefined }): string {
  const locale = params.locale ?? DEFAULT_SITE_LOCALE;
  if (locale === DEFAULT_SITE_LOCALE) return `${WEEKDAY_NAMES[weekdayOf(params.isoDate)]?.slice(0, 3) ?? ''}, ${formatIsoDateBr(params.isoDate)}`;
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${params.isoDate}T00:00:00Z`));
}

const RANGE_CONNECTOR: Readonly<Record<SiteLocale, string>> = { 'pt-BR': ' a ', en: ' to ', es: ' al ', 'zh-CN': ' 至 ' };

export function describeDayRange(params: { readonly from: string; readonly to: string; readonly locale: SiteLocale | undefined }): string {
  const { locale } = params;
  return `${describeDay({ isoDate: params.from, locale })}${RANGE_CONNECTOR[locale ?? DEFAULT_SITE_LOCALE]}${describeDay({ isoDate: params.to, locale })}`;
}

export function describeDayAtTime(params: { readonly isoDate: string; readonly time: string; readonly locale: SiteLocale | undefined }): string {
  const connector = mailTextsOf(params.locale).at;
  return `${describeDay({ isoDate: params.isoDate, locale: params.locale })} ${connector ? `${connector} ` : ''}${params.time}`;
}

const CHARGE_PURPOSE_WORDS: Readonly<Record<SiteLocale, Readonly<Record<string, string>>>> = {
  'pt-BR': { deposit: 'o sinal', full: 'o valor da estadia', balance: 'o saldo', security_deposit: 'a caução' },
  en: { deposit: 'the deposit', full: 'the stay', balance: 'the balance', security_deposit: 'the security deposit' },
  es: { deposit: 'la seña', full: 'el valor de la estadía', balance: 'el saldo', security_deposit: 'el depósito de garantía' },
  'zh-CN': { deposit: '定金', full: '住宿费用', balance: '尾款', security_deposit: '押金' },
};

// What a charge pays, as the guest reads it in the e-mail ("Falta pagar o sinal…").
export function describeChargePurpose(params: { readonly purpose: string; readonly locale: SiteLocale | undefined }): string {
  const words = CHARGE_PURPOSE_WORDS[params.locale ?? DEFAULT_SITE_LOCALE];
  return words[params.purpose] ?? words['full'] ?? params.purpose;
}
