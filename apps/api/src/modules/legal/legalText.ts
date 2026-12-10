// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import type { LegalPageKind } from './legal.constant';

type ControllerParams = { readonly displayName: string; readonly legalName: string; readonly taxId: string; readonly address: string };
type JurisdictionParams = { readonly city: string; readonly state: string };

// Every sentence the legal module writes itself (the long texts live in legalTemplates.*.ts).
export type LegalText = {
  readonly titles: Readonly<Record<LegalPageKind, string>>;
  readonly descriptions: Readonly<Record<LegalPageKind, (name: string) => string>>;
  readonly updatedLabel: string;
  readonly postalCodeLabel: string;
  readonly fallbackChannels: string;
  readonly channelJoiner: string;
  readonly emailSentence: (email: string) => string;
  readonly phoneSentence: (phone: string) => string;
  readonly emailLine: (email: string) => string;
  readonly phoneLine: (phone: string) => string;
  readonly controller: (params: ControllerParams) => string;
  readonly jurisdiction: (params: JurisdictionParams) => string;
  readonly fallbackJurisdiction: string;
  readonly menuTitle: (siteName: string) => string;
  readonly menuDescription: (siteName: string) => string;
  readonly linksDescription: (siteName: string) => string;
  // The paragraph about cancelling a PAID reservation (deadline, refund bands, yearly limit), written from the company's own booking rules.
  readonly cancellationRules: (params: CancellationRulesParams) => string;
};

export type CancellationRulesParams = {
  readonly minDays: number; readonly limitPerYear: number; readonly bands: readonly { readonly minDaysBeforeCheckIn: number; readonly refundPercent: number }[]; readonly contact: string;
};

type CancellationWords = {
  readonly intro: (minDays: number) => string; readonly band: (params: { readonly days: number; readonly percent: number }) => string; readonly lastBand: (params: { readonly belowDays: number; readonly percent: number }) => string;
  readonly bandsLead: string; readonly after: string; readonly limit: (params: { readonly limit: number; readonly contact: string }) => string; readonly unpaid: string; readonly separator: string;
};

function buildCancellationRules(words: CancellationWords, params: CancellationRulesParams): string {
  const ordered = [...params.bands].sort((a, b) => b.minDaysBeforeCheckIn - a.minDaysBeforeCheckIn);
  const lines = ordered.map((band, index) => (band.minDaysBeforeCheckIn > 0
    ? words.band({ days: band.minDaysBeforeCheckIn, percent: band.refundPercent })
    : words.lastBand({ belowDays: ordered[index - 1]?.minDaysBeforeCheckIn ?? 0, percent: band.refundPercent })));
  return [words.intro(params.minDays), `${words.bandsLead} ${lines.join(words.separator)}.`, words.after, ...(params.limitPerYear > 0 ? [words.limit({ limit: params.limitPerYear, contact: params.contact })] : []), words.unpaid].join(' ');
}

const PORTUGUESE_CANCELLATION: CancellationWords = {
  intro: (minDays) => `**Reserva paga:** você pode pedir o cancelamento pela sua área do hóspede até ${minDays} dias antes da entrada.`,
  band: ({ days, percent }) => `com ${days} dias ou mais de antecedência, ${percent}% do valor pago`,
  lastBand: ({ belowDays, percent }) => `com menos de ${belowDays} dias, ${percent}% do valor pago`,
  bandsLead: 'A devolução segue estas faixas:', separator: '; ',
  after: 'A equipe analisa o pedido; se aprovar, a reserva é cancelada e o valor volta pela mesma forma de pagamento. Antes de cancelar, mostramos outras datas possíveis pelo mesmo valor.',
  limit: ({ limit, contact }) => `Cada pessoa pode cancelar até ${limit} reservas pagas por ano; ao chegar nesse limite, novas reservas dependem de liberação da equipe, que você pode pedir ${contact}.`,
  unpaid: 'Reservas ainda sem pagamento podem ser canceladas a qualquer momento, sem custo.',
};

const ENGLISH_CANCELLATION: CancellationWords = {
  intro: (minDays) => `**Paid reservation:** you can ask to cancel from your guest area up to ${minDays} days before check-in.`,
  band: ({ days, percent }) => `with ${days} days or more of notice, ${percent}% of the amount paid`,
  lastBand: ({ belowDays, percent }) => `with less than ${belowDays} days, ${percent}% of the amount paid`,
  bandsLead: 'The refund follows these bands:', separator: '; ',
  after: 'Our team reviews the request; if approved, the reservation is cancelled and the amount goes back through the same payment method. Before cancelling, we show other possible dates at the same price.',
  limit: ({ limit, contact }) => `Each person may cancel up to ${limit} paid reservations a year; at that limit, new reservations need to be released by our team, which you can ask ${contact}.`,
  unpaid: 'Reservations that are still unpaid can be cancelled at any time at no cost.',
};

const SPANISH_CANCELLATION: CancellationWords = {
  intro: (minDays) => `**Reserva pagada:** puedes pedir la cancelación desde tu área del huésped hasta ${minDays} días antes de la entrada.`,
  band: ({ days, percent }) => `con ${days} días o más de antelación, ${percent}% del importe pagado`,
  lastBand: ({ belowDays, percent }) => `con menos de ${belowDays} días, ${percent}% del importe pagado`,
  bandsLead: 'La devolución sigue estos tramos:', separator: '; ',
  after: 'El equipo revisa la solicitud; si la aprueba, la reserva se cancela y el importe vuelve por la misma forma de pago. Antes de cancelar, mostramos otras fechas posibles por el mismo valor.',
  limit: ({ limit, contact }) => `Cada persona puede cancelar hasta ${limit} reservas pagadas por año; al llegar a ese límite, las nuevas reservas dependen de que el equipo las libere, lo que puedes pedir ${contact}.`,
  unpaid: 'Las reservas aún sin pago se pueden cancelar en cualquier momento, sin costo.',
};

const CHINESE_CANCELLATION: CancellationWords = {
  intro: (minDays) => `**已付款预订：** 您可在入住前 ${minDays} 天之前，通过住客专区申请取消。`,
  band: ({ days, percent }) => `提前 ${days} 天或以上，退还已付金额的 ${percent}%`,
  lastBand: ({ belowDays, percent }) => `不足 ${belowDays} 天，退还已付金额的 ${percent}%`,
  bandsLead: '退款按以下档位：', separator: '；',
  after: '团队会审核申请；批准后预订即被取消，款项原路退回。取消前，我们会展示价格相同的其他可选日期。',
  limit: ({ limit, contact }) => `每人每年最多可取消 ${limit} 笔已付款预订；达到上限后，新预订需由团队解除限制，您可${contact}提出。`,
  unpaid: '尚未付款的预订可随时取消，无需任何费用。',
};

const withState = ({ city, state }: JurisdictionParams): string => `${city}${state ? `/${state}` : ''}`;
const joinParts = (parts: readonly string[], separator = ', '): string => parts.join(separator);

const PORTUGUESE: LegalText = {
  titles: { privacy: 'Política de Privacidade', terms: 'Termos de Uso', deletion: 'Exclusão de dados' },
  descriptions: {
    privacy: (name) => `Como ${name} trata os seus dados pessoais, para quê, por quanto tempo e como exercer os seus direitos (LGPD).`,
    terms: (name) => `Regras de uso do site e do atendimento por WhatsApp de ${name}: reservas, preços, cancelamento e responsabilidades.`,
    deletion: (name) => `Como pedir a exclusão dos seus dados em ${name}, o que é apagado, o que a lei manda guardar e em quanto tempo respondemos.`,
  },
  updatedLabel: 'Última atualização', postalCodeLabel: 'CEP', fallbackChannels: 'pelos canais de contato publicados neste site', channelJoiner: ' ou ',
  emailSentence: (email) => `pelo e-mail **${email}**`, phoneSentence: (phone) => `pelo WhatsApp ou telefone **${phone}**`,
  emailLine: (email) => `- E-mail: ${email}`, phoneLine: (phone) => `- WhatsApp ou telefone: ${phone}`,
  controller: ({ displayName, legalName, taxId, address }) => {
    const named = legalName === displayName ? `**${legalName}**` : `**${legalName}** (nome fantasia ${displayName})`;
    const parts = [named, ...(taxId ? [`inscrita no CNPJ ${taxId}`] : []), ...(address ? [`com sede em ${address}`] : [])];
    return `${joinParts(parts)}, é a responsável (controladora) pelo tratamento dos dados pessoais descritos nesta página.`;
  },
  jurisdiction: (params) => `foro da comarca de ${withState(params)}`, fallbackJurisdiction: 'foro do domicílio do consumidor',
  menuTitle: (siteName) => `Cardápio — ${siteName}`,
  menuDescription: (siteName) => `Cardápio do ${siteName}: veja os pratos e faça seu pedido antecipado.`,
  linksDescription: (siteName) => `Todos os links do ${siteName}: reservas, contato e mais.`,
  cancellationRules: (params) => buildCancellationRules(PORTUGUESE_CANCELLATION, params),
};

const ENGLISH: LegalText = {
  titles: { privacy: 'Privacy Policy', terms: 'Terms of Use', deletion: 'Data deletion' },
  descriptions: {
    privacy: (name) => `How ${name} handles your personal data, why, for how long and how to exercise your rights (LGPD).`,
    terms: (name) => `Rules for using the website and the WhatsApp service of ${name}: reservations, prices, cancellation and liability.`,
    deletion: (name) => `How to ask ${name} to delete your data, what is deleted, what the law requires us to keep and how fast we reply.`,
  },
  updatedLabel: 'Last updated', postalCodeLabel: 'CEP', fallbackChannels: 'through the contact channels published on this site', channelJoiner: ' or ',
  emailSentence: (email) => `by e-mail at **${email}**`, phoneSentence: (phone) => `by WhatsApp or phone at **${phone}**`,
  emailLine: (email) => `- E-mail: ${email}`, phoneLine: (phone) => `- WhatsApp or phone: ${phone}`,
  controller: ({ displayName, legalName, taxId, address }) => {
    const named = legalName === displayName ? `**${legalName}**` : `**${legalName}** (trade name ${displayName})`;
    const parts = [named, ...(taxId ? [`registered under CNPJ ${taxId}`] : []), ...(address ? [`headquartered at ${address}`] : [])];
    return `${joinParts(parts)}, is the controller responsible for the processing of the personal data described on this page.`;
  },
  jurisdiction: (params) => `the court of the judicial district of ${withState(params)}, Brazil`, fallbackJurisdiction: "the court of the consumer's place of residence",
  menuTitle: (siteName) => `Menu — ${siteName}`,
  menuDescription: (siteName) => `${siteName} menu: see the dishes and place your advance order.`,
  linksDescription: (siteName) => `All the links of ${siteName}: bookings, contact and more.`,
  cancellationRules: (params) => buildCancellationRules(ENGLISH_CANCELLATION, params),
};

const SPANISH: LegalText = {
  titles: { privacy: 'Política de Privacidad', terms: 'Términos de Uso', deletion: 'Eliminación de datos' },
  descriptions: {
    privacy: (name) => `Cómo ${name} trata tus datos personales, para qué, por cuánto tiempo y cómo ejercer tus derechos (LGPD).`,
    terms: (name) => `Reglas de uso de la web y de la atención por WhatsApp de ${name}: reservas, precios, cancelación y responsabilidades.`,
    deletion: (name) => `Cómo pedir la eliminación de tus datos en ${name}, qué se borra, qué manda guardar la ley y en cuánto tiempo respondemos.`,
  },
  updatedLabel: 'Última actualización', postalCodeLabel: 'CEP', fallbackChannels: 'por los canales de contacto publicados en esta web', channelJoiner: ' o ',
  emailSentence: (email) => `por correo electrónico a **${email}**`, phoneSentence: (phone) => `por WhatsApp o teléfono al **${phone}**`,
  emailLine: (email) => `- Correo electrónico: ${email}`, phoneLine: (phone) => `- WhatsApp o teléfono: ${phone}`,
  controller: ({ displayName, legalName, taxId, address }) => {
    const named = legalName === displayName ? `**${legalName}**` : `**${legalName}** (nombre comercial ${displayName})`;
    const parts = [named, ...(taxId ? [`inscrita con el CNPJ ${taxId}`] : []), ...(address ? [`con sede en ${address}`] : [])];
    return `${joinParts(parts)}, es la responsable (controladora) del tratamiento de los datos personales descritos en esta página.`;
  },
  jurisdiction: (params) => `el foro de la comarca de ${withState(params)}, Brasil`, fallbackJurisdiction: 'el foro del domicilio del consumidor',
  menuTitle: (siteName) => `Menú — ${siteName}`,
  menuDescription: (siteName) => `Menú de ${siteName}: mira los platos y haz tu pedido anticipado.`,
  linksDescription: (siteName) => `Todos los enlaces de ${siteName}: reservas, contacto y más.`,
  cancellationRules: (params) => buildCancellationRules(SPANISH_CANCELLATION, params),
};

const CHINESE: LegalText = {
  titles: { privacy: '隐私政策', terms: '使用条款', deletion: '数据删除' },
  descriptions: {
    privacy: (name) => `${name} 如何处理您的个人数据、处理目的、保存期限以及如何行使您的权利（LGPD）。`,
    terms: (name) => `${name} 网站和 WhatsApp 客服的使用规则：预订、价格、取消和责任。`,
    deletion: (name) => `如何向 ${name} 申请删除您的数据、会删除哪些数据、法律要求保留哪些数据以及我们多久答复。`,
  },
  updatedLabel: '最后更新', postalCodeLabel: '邮编', fallbackChannels: '通过本网站公布的联系渠道', channelJoiner: '或',
  emailSentence: (email) => `通过电子邮件 **${email}**`, phoneSentence: (phone) => `通过 WhatsApp 或电话 **${phone}**`,
  emailLine: (email) => `- 电子邮件：${email}`, phoneLine: (phone) => `- WhatsApp 或电话：${phone}`,
  controller: ({ displayName, legalName, taxId, address }) => {
    const named = legalName === displayName ? `**${legalName}**` : `**${legalName}**（商号 ${displayName}）`;
    const parts = [named, ...(taxId ? [`CNPJ 登记号 ${taxId}`] : []), ...(address ? [`注册地址 ${address}`] : [])];
    return `${joinParts(parts, '，')}，是本页所述个人数据处理的责任方（控制者）。`;
  },
  jurisdiction: (params) => `${withState(params)} 地区法院（巴西）`, fallbackJurisdiction: '消费者住所地法院',
  menuTitle: (siteName) => `菜单 — ${siteName}`,
  menuDescription: (siteName) => `${siteName} 菜单：查看菜品并提前下单。`,
  linksDescription: (siteName) => `${siteName} 的所有链接：预订、联系方式等。`,
  cancellationRules: (params) => buildCancellationRules(CHINESE_CANCELLATION, params),
};

const TEXTS: Readonly<Record<SiteLocale, LegalText>> = { 'pt-BR': PORTUGUESE, en: ENGLISH, es: SPANISH, 'zh-CN': CHINESE };

export function legalTextOf(locale: SiteLocale): LegalText {
  return TEXTS[locale];
}

// "28 de novembro de 2026", "28 November 2026", "2026年11月28日": the stored ISO day written in the page's language.
export function describeLegalDate(params: { readonly isoDate: string; readonly locale: SiteLocale }): string {
  const [year, month, day] = params.isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  return new Intl.DateTimeFormat(params.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}
