// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The words the system itself puts in an e-mail (summary card, footer, buttons, dates): the guest's language; staff e-mails stay Portuguese.
import { DEFAULT_SITE_LOCALE, isSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';
import { WEEKDAY_NAMES, formatIsoDateBr, weekdayOf } from '@/shared/time/dates';

export type MailPillKey = 'waiting' | 'confirmed' | 'changed' | 'cancelled';
export type MailCancelledStatus = 'cancelled' | 'refused';

export type MailTexts = {
  readonly summary: {
    readonly title: string; readonly staffTitle: string; readonly visit: string; readonly eventOn: string; readonly occasion: string; readonly reservation: string; readonly guest: string;
    readonly package: string; readonly before: string; readonly now: string; readonly dates: string; readonly people: string; readonly addons: string;
    readonly onePerson: string; readonly manyPeople: string;
  };
  readonly pills: Readonly<Record<MailPillKey, string>>;
  readonly footer: {
    readonly guest: string; readonly account: string; readonly staff: string; readonly rights: string; readonly platformPrefix: string; readonly platformSuffix: string; readonly route: string; readonly rawLinkCaption: string;
  };
  readonly reservationFallback: string;
  readonly friendFallback: string;
  readonly at: string;
  readonly cancelled: Readonly<Record<MailCancelledStatus, { readonly label: string; readonly title: string; readonly text: string }>>;
  readonly validUntil: string;
  readonly priceFrom: string;
  readonly duration: { readonly hours: string; readonly oneHour: string; readonly minutes: string };
  readonly buttons: Readonly<Record<string, string>>;
};

const PORTUGUESE: MailTexts = {
  summary: {
    title: 'Resumo da reserva', staffTitle: 'Reserva', visit: 'Visita', eventOn: 'Evento em', occasion: 'Ocasião', reservation: 'Reserva', guest: 'Hóspede', package: 'Pacote', before: 'Antes', now: 'Agora',
    dates: 'Datas', people: 'Pessoas', addons: 'Opcionais', onePerson: '1 pessoa', manyPeople: '{count} pessoas',
  },
  pills: { waiting: 'Aguardando confirmação', confirmed: 'Confirmada', changed: 'Data alterada', cancelled: 'Cancelada' },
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
  validUntil: 'Vale até {date}.', priceFrom: 'a partir de {price}',
  duration: { hours: '{count} horas', oneHour: '1 hora', minutes: '{count} minutos' },
  buttons: {},
};

const ENGLISH: MailTexts = {
  summary: {
    title: 'Reservation summary', staffTitle: 'Reservation', visit: 'Visit', eventOn: 'Event on', occasion: 'Occasion', reservation: 'Reservation', guest: 'Guest', package: 'Package', before: 'Before', now: 'Now',
    dates: 'Dates', people: 'Guests', addons: 'Extras', onePerson: '1 guest', manyPeople: '{count} guests',
  },
  pills: { waiting: 'Awaiting confirmation', confirmed: 'Confirmed', changed: 'Date changed', cancelled: 'Cancelled' },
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
  validUntil: 'Valid until {date}.', priceFrom: 'from {price}',
  duration: { hours: '{count} hours', oneHour: '1 hour', minutes: '{count} minutes' },
  buttons: {
    'Como chegar': 'Get directions', 'Avaliar a estadia': 'Review your stay', 'Ver minha conta': 'View my account', 'Confirmar meu e-mail': 'Confirm my e-mail', 'Criar uma nova senha': 'Create a new password',
    'Confirmar novo e-mail': 'Confirm new e-mail', 'Ir para o site': 'Go to the website', 'Reservar com desconto': 'Book with a discount',
  },
};

const SPANISH: MailTexts = {
  summary: {
    title: 'Resumen de la reserva', staffTitle: 'Reserva', visit: 'Visita', eventOn: 'Evento el', occasion: 'Ocasión', reservation: 'Reserva', guest: 'Huésped', package: 'Paquete', before: 'Antes', now: 'Ahora',
    dates: 'Fechas', people: 'Personas', addons: 'Extras', onePerson: '1 persona', manyPeople: '{count} personas',
  },
  pills: { waiting: 'Pendiente de confirmación', confirmed: 'Confirmada', changed: 'Fecha cambiada', cancelled: 'Cancelada' },
  footer: {
    guest: 'Recibes este correo por una reserva o solicitud hecha en el sitio web o por WhatsApp.',
    account: 'Recibes este correo porque alguien usó tu dirección en la cuenta del sitio web.',
    staff: PORTUGUESE.footer.staff, rights: 'Todos los derechos reservados.', platformPrefix: 'Plataforma Reservada — una solución de ', platformSuffix: '', route: 'Cómo llegar',
    rawLinkCaption: 'Si el botón no se abre, copia y pega esta dirección en tu navegador:',
  },
  reservationFallback: 'Reserva', friendFallback: 'amigo', at: 'a las',
  cancelled: {
    cancelled: { label: 'Cancelada', title: 'Tu reserva fue cancelada', text: 'Tu reserva fue cancelada.' },
    refused: { label: 'Rechazada', title: 'No pudimos confirmar tu reserva', text: 'Lamentablemente no tenemos disponibilidad para las fechas solicitadas.' },
  },
  validUntil: 'Válido hasta el {date}.', priceFrom: 'desde {price}',
  duration: { hours: '{count} horas', oneHour: '1 hora', minutes: '{count} minutos' },
  buttons: {
    'Como chegar': 'Cómo llegar', 'Avaliar a estadia': 'Valorar tu estancia', 'Ver minha conta': 'Ver mi cuenta', 'Confirmar meu e-mail': 'Confirmar mi correo', 'Criar uma nova senha': 'Crear una contraseña nueva',
    'Confirmar novo e-mail': 'Confirmar el nuevo correo', 'Ir para o site': 'Ir al sitio web', 'Reservar com desconto': 'Reservar con descuento',
  },
};

const CHINESE: MailTexts = {
  summary: {
    title: '预订摘要', staffTitle: '预订', visit: '参观', eventOn: '活动日期', occasion: '场合', reservation: '预订', guest: '住客', package: '套餐', before: '原日期', now: '现日期',
    dates: '日期', people: '人数', addons: '附加项目', onePerson: '1 人', manyPeople: '{count} 人',
  },
  pills: { waiting: '等待确认', confirmed: '已确认', changed: '日期已更改', cancelled: '已取消' },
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
  validUntil: '有效期至 {date}。', priceFrom: '{price} 起',
  duration: { hours: '{count} 小时', oneHour: '1 小时', minutes: '{count} 分钟' },
  buttons: {
    'Como chegar': '查看路线', 'Avaliar a estadia': '评价您的住宿', 'Ver minha conta': '查看我的账户', 'Confirmar meu e-mail': '确认我的邮箱', 'Criar uma nova senha': '创建新密码',
    'Confirmar novo e-mail': '确认新邮箱', 'Ir para o site': '前往网站', 'Reservar com desconto': '享折扣预订',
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
