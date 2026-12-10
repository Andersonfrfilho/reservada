// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { translateBookingPortuguese, type BookingTranslate } from '@/shared/booking/bookingText';
import { formatMessage, type MessageParams } from '@/shared/i18n/formatMessage';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { currentBotLocale } from './botLocale';

// The fixed words of the summaries the robot builds in code (reservation, order, table, "Sua reserva"); names, notes and addresses stay as the company wrote them.
const SUMMARY_PT = {
  'summary.reservation': 'Resumo da reserva', 'summary.order': 'Resumo do pedido', 'summary.table': 'Resumo da mesa', 'summary.yours': 'Sua reserva', 'summary.reschedule': 'Troca de data',
  'package': '📦 Pacote', 'toBeArranged': 'A combinar', 'date': '📅 Data', 'until': 'Até', 'stay': '📅 Estadia', 'when': '📅 Quando', 'checkIn': 'Entrada', 'checkOut': 'Saída',
  'guests': '🙋 Hóspedes', 'invitees': '🙋 Convidados', 'people': '🙋 Pessoas', 'name': 'Nome', 'email': '✉️ E-mail', 'notes': 'Observação', 'addon': '🎉 Opcional: {label} (a equipe confirma o valor)',
  'value': '💰 Valor', 'place': '📍 Local', 'estimate': 'Estimativa', 'nightlyFrom': 'Diária a partir de', 'priceFrom': 'A partir de', 'finalValue': 'Valor final confirmado pela equipe',
  'priceOnRequest': 'Valor sob consulta', 'discount': 'Desconto de {percent}%', 'offer': 'Oferta {name}', 'withDiscount': 'Valor com desconto', 'upTo': '👥 Até {capacity}', 'holiday': 'feriado de {name}', 'order': '🍽️ Pedido', 'total': 'Total', 'paidOnSite': 'Pago no local', 'includedSide': 'incluso no prato',
  'time': 'Horário', 'onBehalfOf': '🙋 Em nome de', 'tableAtRestaurant': '🍽️ Mesa no restaurante', 'reservationTitle': '🙋 Reserva', 'companions': 'Acompanhantes informados: {count}',
  'company': '🏢 Empresa', 'status': '📌 Situação', 'today': '📅 Hoje', 'afterChange': '📅 Depois da troca', 'at': 'às', 'lodging': '🏡 Hospedagem', 'event': '🎉 Evento',
  'statusPending': 'aguardando a confirmação da equipe', 'statusAwaitingPayment': 'reserva aguardando pagamento', 'statusPaymentConfirming': 'em confirmação (pagamento aprovado, aguardando a compensação)', 'statusConfirmed': 'confirmada',
  'months': 'jan,fev,mar,abr,mai,jun,jul,ago,set,out,nov,dez',
} as const;

type SummaryTextKey = keyof typeof SUMMARY_PT;
type SummaryDictionary = Readonly<Record<SummaryTextKey, string>>;

const SUMMARY_EN: SummaryDictionary = {
  'summary.reservation': 'Reservation summary', 'summary.order': 'Order summary', 'summary.table': 'Table summary', 'summary.yours': 'Your reservation', 'summary.reschedule': 'Date change',
  'package': '📦 Package', 'toBeArranged': 'To be arranged', 'date': '📅 Date', 'until': 'Until', 'stay': '📅 Stay', 'when': '📅 When', 'checkIn': 'Check-in', 'checkOut': 'Check-out',
  'guests': '🙋 Guests', 'invitees': '🙋 Guests', 'people': '🙋 People', 'name': 'Name', 'email': '✉️ E-mail', 'notes': 'Notes', 'addon': '🎉 Extra: {label} (the team confirms the price)',
  'value': '💰 Price', 'place': '📍 Location', 'estimate': 'Estimate', 'nightlyFrom': 'Per night from', 'priceFrom': 'From', 'finalValue': 'Final price confirmed by the team',
  'priceOnRequest': 'Price on request', 'discount': '{percent}% discount', 'offer': 'Offer {name}', 'withDiscount': 'Price with discount', 'upTo': '👥 Up to {capacity}', 'holiday': 'public holiday: {name}', 'order': '🍽️ Order', 'total': 'Total', 'paidOnSite': 'Paid on site', 'includedSide': 'included with the dish',
  'time': 'Time', 'onBehalfOf': '🙋 In the name of', 'tableAtRestaurant': '🍽️ Table at the restaurant', 'reservationTitle': '🙋 Reservation', 'companions': 'Companions registered: {count}',
  'company': '🏢 Company', 'status': '📌 Status', 'today': '📅 Today', 'afterChange': '📅 After the change', 'at': 'at', 'lodging': '🏡 Lodging', 'event': '🎉 Event',
  'statusPending': 'awaiting the team confirmation', 'statusAwaitingPayment': 'reservation awaiting payment', 'statusPaymentConfirming': 'being confirmed (payment approved, waiting for it to clear)', 'statusConfirmed': 'confirmed',
  'months': 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec',
};

const SUMMARY_ES: SummaryDictionary = {
  'summary.reservation': 'Resumen de la reserva', 'summary.order': 'Resumen del pedido', 'summary.table': 'Resumen de la mesa', 'summary.yours': 'Tu reserva', 'summary.reschedule': 'Cambio de fecha',
  'package': '📦 Paquete', 'toBeArranged': 'A convenir', 'date': '📅 Fecha', 'until': 'Hasta', 'stay': '📅 Estancia', 'when': '📅 Cuándo', 'checkIn': 'Entrada', 'checkOut': 'Salida',
  'guests': '🙋 Huéspedes', 'invitees': '🙋 Invitados', 'people': '🙋 Personas', 'name': 'Nombre', 'email': '✉️ Correo', 'notes': 'Observación', 'addon': '🎉 Opcional: {label} (el equipo confirma el valor)',
  'value': '💰 Valor', 'place': '📍 Lugar', 'estimate': 'Estimación', 'nightlyFrom': 'Por noche desde', 'priceFrom': 'Desde', 'finalValue': 'Valor final confirmado por el equipo',
  'priceOnRequest': 'Precio a consultar', 'discount': 'Descuento del {percent}%', 'offer': 'Oferta {name}', 'withDiscount': 'Valor con descuento', 'upTo': '👥 Hasta {capacity}', 'holiday': 'feriado: {name}', 'order': '🍽️ Pedido', 'total': 'Total', 'paidOnSite': 'Se paga en el lugar', 'includedSide': 'incluido en el plato',
  'time': 'Hora', 'onBehalfOf': '🙋 A nombre de', 'tableAtRestaurant': '🍽️ Mesa en el restaurante', 'reservationTitle': '🙋 Reserva', 'companions': 'Acompañantes informados: {count}',
  'company': '🏢 Empresa', 'status': '📌 Situación', 'today': '📅 Hoy', 'afterChange': '📅 Después del cambio', 'at': 'a las', 'lodging': '🏡 Alojamiento', 'event': '🎉 Evento',
  'statusPending': 'a la espera de la confirmación del equipo', 'statusAwaitingPayment': 'reserva a la espera del pago', 'statusPaymentConfirming': 'en confirmación (pago aprobado, a la espera de la compensación)', 'statusConfirmed': 'confirmada',
  'months': 'ene,feb,mar,abr,may,jun,jul,ago,sep,oct,nov,dic',
};

const SUMMARY_ZH: SummaryDictionary = {
  'summary.reservation': '预订摘要', 'summary.order': '订餐摘要', 'summary.table': '餐桌摘要', 'summary.yours': '您的预订', 'summary.reschedule': '更改日期',
  'package': '📦 套餐', 'toBeArranged': '待定', 'date': '📅 日期', 'until': '至', 'stay': '📅 住宿', 'when': '📅 时间', 'checkIn': '入住', 'checkOut': '退房',
  'guests': '🙋 住客', 'invitees': '🙋 宾客', 'people': '🙋 人员', 'name': '姓名', 'email': '✉️ 邮箱', 'notes': '备注', 'addon': '🎉 增值项目：{label}（价格由团队确认）',
  'value': '💰 价格', 'place': '📍 地点', 'estimate': '预估', 'nightlyFrom': '每晚起价', 'priceFrom': '起价', 'finalValue': '最终价格以团队确认为准',
  'priceOnRequest': '价格面议', 'discount': '{percent}% 折扣', 'offer': '优惠 {name}', 'withDiscount': '折后价格', 'upTo': '👥 最多 {capacity}', 'holiday': '公共假日：{name}', 'order': '🍽️ 订餐', 'total': '合计', 'paidOnSite': '到店付款', 'includedSide': '含在主菜内',
  'time': '时间', 'onBehalfOf': '🙋 登记姓名', 'tableAtRestaurant': '🍽️ 餐厅餐桌', 'reservationTitle': '🙋 预订', 'companions': '已登记的同行人员：{count}',
  'company': '🏢 公司', 'status': '📌 状态', 'today': '📅 目前', 'afterChange': '📅 更改后', 'at': '', 'lodging': '🏡 住宿', 'event': '🎉 活动',
  'statusPending': '等待团队确认', 'statusAwaitingPayment': '预订等待付款', 'statusPaymentConfirming': '确认中（付款已批准，等待到账）', 'statusConfirmed': '已确认',
  'months': '1月,2月,3月,4月,5月,6月,7月,8月,9月,10月,11月,12月',
};

const SUMMARY_DICTIONARIES: Readonly<Record<SiteLocale, Readonly<Record<SummaryTextKey, string>>>> = { 'pt-BR': SUMMARY_PT, en: SUMMARY_EN, es: SUMMARY_ES, 'zh-CN': SUMMARY_ZH };

export function summaryText(key: SummaryTextKey, params?: MessageParams): string {
  const locale = currentBotLocale();
  return formatMessage({ template: SUMMARY_DICTIONARIES[locale][key], locale, ...(params ? { params } : {}) });
}

export function monthAbbreviations(): readonly string[] {
  return summaryText('months').split(',');
}

// Party and ages sentences (`describeParty`) in the contact's language; unknown keys fall back to the Portuguese ones.
const BOOKING_OTHER: Readonly<Record<Exclude<SiteLocale, 'pt-BR'>, Readonly<Record<string, string>>>> = {
  en: {
    'stay.form.ageMonths': '{months} {months, plural, =1 {month} other {months}}', 'stay.form.ageUnderOne': 'under 1 year',
    'stay.form.ageYears': '{age} {age, plural, =1 {year} other {years}}', 'stay.form.ageListYears': '{ages} years', 'stay.form.listMany': '{head} and {last}',
    'stay.form.partyAdults': '{count} {count, plural, =1 {adult} other {adults}}', 'stay.form.partyChildren': '{count} {count, plural, =1 {child} other {children}}{ages}',
    'stay.form.partyBabies': '{count} {count, plural, =1 {baby} other {babies}} ({ages})', 'stay.form.partyAgesParentheses': ' ({ages})',
    'stay.form.cribNo': 'crib: no', 'stay.form.cribYes': 'crib: yes', 'stay.form.cribCount': 'cribs: {count}',
  },
  es: {
    'stay.form.ageMonths': '{months} {months, plural, =1 {mes} other {meses}}', 'stay.form.ageUnderOne': 'menos de 1 año',
    'stay.form.ageYears': '{age} {age, plural, =1 {año} other {años}}', 'stay.form.ageListYears': '{ages} años', 'stay.form.listMany': '{head} y {last}',
    'stay.form.partyAdults': '{count} {count, plural, =1 {adulto} other {adultos}}', 'stay.form.partyChildren': '{count} {count, plural, =1 {niño} other {niños}}{ages}',
    'stay.form.partyBabies': '{count} {count, plural, =1 {bebé} other {bebés}} ({ages})', 'stay.form.partyAgesParentheses': ' ({ages})',
    'stay.form.cribNo': 'cuna: no', 'stay.form.cribYes': 'cuna: sí', 'stay.form.cribCount': 'cunas: {count}',
  },
  'zh-CN': {
    'stay.form.ageMonths': '{months}个月', 'stay.form.ageUnderOne': '不满1岁', 'stay.form.ageYears': '{age}岁', 'stay.form.ageListYears': '{ages}岁', 'stay.form.listMany': '{head}和{last}',
    'stay.form.partyAdults': '{count}位成人', 'stay.form.partyChildren': '{count}位儿童{ages}', 'stay.form.partyBabies': '{count}位婴儿（{ages}）', 'stay.form.partyAgesParentheses': '（{ages}）',
    'stay.form.cribNo': '婴儿床：不需要', 'stay.form.cribYes': '婴儿床：需要', 'stay.form.cribCount': '婴儿床：{count}',
  },
};

export function botBookingTranslate(): BookingTranslate {
  const locale = currentBotLocale();
  if (locale === 'pt-BR') return translateBookingPortuguese;
  return (key, params) => {
    const template = BOOKING_OTHER[locale][key];
    return template === undefined ? translateBookingPortuguese(key, params) : formatMessage({ template, locale, ...(params ? { params } : {}) });
  };
}
