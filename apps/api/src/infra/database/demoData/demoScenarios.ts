// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import sharp from 'sharp';

import { MILLISECONDS_PER_DAY } from './demoData.constant';
import type { DemoChat } from './demoChat';
import type { DemoStay } from './demoStays';
import type { DemoStaff } from './demoStaff';

// A menu entry keeps its action as id, with a numeric suffix when the company repeats the action.
const menuEntry = (action: string): RegExp => new RegExp(`^${action}(_\\d+)?$`);
const MENU = {
  LODGING: menuEntry('lodging_packages'), RESTAURANT: menuEntry('restaurant_menu'), RESERVATION: menuEntry('reservation_request'), FAQ: menuEntry('faq'),
} as const;
const OPTION = { EVENT: 'event', NONE: 'none', RESERVE: 'reserve', PROFILE: 'profile', SKIP: 'skip', NO_OCCASION: 'no', CONFIRM: 'confirm', ORDER: 'order', FINISH: 'finish', THANKS: 'thanks' } as const;
const GREETING = 'oi';
const ASK_FOR_PERSON = 'Quero falar com um atendente';
const WELCOME_BACK = 'Perfeito, obrigado!';
const STAFF_GREETING = 'Olá! Aqui é da recepção, em que posso ajudar?';
const MINIMUM_PDF = '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

// A lodging package and a stay its rules accept (start weekday, fixed length, group size, free units), so the bot offers it.
export type LodgingPlan = { readonly packageId: string; readonly stay: DemoStay };
export type ScenarioContext = { readonly chat: DemoChat; readonly staff: DemoStaff | undefined; readonly now: Date; readonly lodgingPlan: LodgingPlan | undefined };
export type DemoScenario = {
  readonly key: string;
  readonly hoursAgo: number;
  readonly isRead: boolean;
  readonly needsStaff: boolean;
  readonly run: (context: ScenarioContext) => Promise<void>;
};

function dayMonthIn(params: { readonly now: Date; readonly days: number }): string {
  const date = new Date(params.now.getTime() + params.days * MILLISECONDS_PER_DAY);
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

async function pickName(chat: DemoChat, typedName: string): Promise<void> {
  if (await chat.offers(OPTION.PROFILE)) await chat.pick(OPTION.PROFILE);
  else await chat.say(typedName);
  // The optional e-mail question comes next: demo contacts give none.
  await chat.pick(OPTION.SKIP);
}

function dayMonthOfIso(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

// Hospedagem lists every package first; the guest picks one, and only then the dates and people are asked.
async function lodgingToPackageList({ chat }: ScenarioContext): Promise<void> {
  await chat.say(GREETING);
  await chat.pick(MENU.LODGING);
}

// Without a plan (a company with no lodging package) the dates are plain ones, 25 days ahead.
async function lodgingRequest(context: ScenarioContext): Promise<void> {
  const { chat, now, lodgingPlan } = context;
  await lodgingToPackageList(context);
  if (lodgingPlan) await chat.pick(lodgingPlan.packageId);
  else await chat.pickFirst();
  await chat.pick(OPTION.RESERVE);
  await chat.say(lodgingPlan ? dayMonthOfIso(lodgingPlan.stay.checkIn) : dayMonthIn({ now, days: 25 }));
  await chat.say(lodgingPlan?.stay.checkOut ? dayMonthOfIso(lodgingPlan.stay.checkOut) : dayMonthIn({ now, days: 27 }));
  await chat.say(`${lodgingPlan?.stay.guests ?? 2} adultos`);
  await chat.say('nenhuma');
  if (lodgingPlan?.stay.priceOptionKey && await chat.offers(lodgingPlan.stay.priceOptionKey)) await chat.pick(lodgingPlan.stay.priceOptionKey);
  await pickName(chat, 'Cliente Exemplo');
  await chat.say('Vamos comemorar um aniversário de casamento');
  await chat.pick(OPTION.NO_OCCASION);
  await chat.pick(OPTION.CONFIRM);
}

async function eventRequest({ chat, now }: ScenarioContext): Promise<void> {
  await chat.say(GREETING);
  await chat.pick(MENU.RESERVATION);
  await chat.pick(OPTION.EVENT);
  await chat.pick(OPTION.NONE);
  await chat.say(dayMonthIn({ now, days: 60 }));
  await chat.say('40');
  await chat.say('nenhuma');
  await pickName(chat, 'Cliente Exemplo');
  await chat.pick(OPTION.SKIP);
  await chat.pick(OPTION.NO_OCCASION);
  await chat.pick(OPTION.CONFIRM);
}

async function restaurantOrder({ chat, now }: ScenarioContext): Promise<void> {
  await chat.say(GREETING);
  await chat.pick(MENU.RESTAURANT);
  await chat.pickFirst();
  await chat.pick(OPTION.ORDER);
  await chat.say(dayMonthIn({ now, days: 4 }));
  await chat.say('12:30');
  await chat.say('2');
  await chat.pickFirst();
  await chat.pickFirst();
  await chat.pick('2');
  await chat.pick(OPTION.FINISH);
  await chat.pick(OPTION.SKIP);
  await chat.pick(OPTION.SKIP);
  await chat.pick(OPTION.CONFIRM);
}

async function handedOver(context: ScenarioContext): Promise<{ readonly staff: DemoStaff; readonly conversationId: string }> {
  await context.chat.say(GREETING);
  await context.chat.say(ASK_FOR_PERSON);
  const conversationId = await context.chat.sessionId();
  if (!context.staff) throw new Error('no staff member to attend');
  await context.staff.takeover(conversationId);
  return { staff: context.staff, conversationId };
}

async function attendedLastByCustomer(context: ScenarioContext): Promise<void> {
  const { staff, conversationId } = await handedOver(context);
  await staff.reply({ conversationId, text: STAFF_GREETING });
  await context.chat.say('Queria saber se aceitam animais pequenos no chalé');
  await staff.reply({ conversationId, text: 'Aceitamos sim, pets pequenos, sem custo adicional.' });
  await context.chat.say(`${WELCOME_BACK} Vou fazer a reserva.`);
}

async function attendedLastByStaff(context: ScenarioContext): Promise<void> {
  const { staff, conversationId } = await handedOver(context);
  await staff.reply({ conversationId, text: STAFF_GREETING });
  await context.chat.say('Preciso mudar a data da minha reserva para a semana seguinte');
  await staff.reply({ conversationId, text: 'Sem problema, vou verificar a agenda e já te respondo por aqui.' });
}

async function resolved(context: ScenarioContext): Promise<void> {
  const { staff, conversationId } = await handedOver(context);
  await staff.reply({ conversationId, text: STAFF_GREETING });
  await context.chat.say('Que horas é o café da manhã?');
  await staff.reply({ conversationId, text: 'O café é servido das 7h30 às 10h, no salão principal.' });
  await context.chat.say(`${WELCOME_BACK} Era só isso.`);
  await staff.release(conversationId);
}

async function sendReceipt(chat: DemoChat): Promise<void> {
  const image = await sharp({ create: { width: 640, height: 400, channels: 3, background: '#dfe8e1' } }).png().toBuffer();
  await chat.sendFile({ mediaType: 'image', buffer: image, mimeType: 'image/png', filename: 'comprovante-demonstracao.png', caption: 'Segue o comprovante do sinal' });
  await chat.sendFile({ mediaType: 'document', buffer: Buffer.from(MINIMUM_PDF), mimeType: 'application/pdf', filename: 'documentos-demonstracao.pdf' });
}

async function attendedWithFiles(context: ScenarioContext): Promise<void> {
  const { staff, conversationId } = await handedOver(context);
  await staff.reply({ conversationId, text: 'Pode enviar o comprovante por aqui mesmo.' });
  await sendReceipt(context.chat);
  await staff.reply({ conversationId, text: 'Recebido, muito obrigado!' });
}

async function resolvedWithFiles(context: ScenarioContext): Promise<void> {
  await attendedWithFiles(context);
  await context.staff?.release(await context.chat.sessionId());
}

async function unknownThreeTimes({ chat }: ScenarioContext): Promise<void> {
  await chat.say(GREETING);
  await chat.say('qual a cor do céu');
  await chat.say('xpto');
  await chat.say('abc');
}

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  { key: 'waiting-human', hoursAgo: 2, isRead: false, needsStaff: false, run: async ({ chat }) => { await chat.say(GREETING); await chat.say(ASK_FOR_PERSON); } },
  { key: 'waiting-after-confusion', hoursAgo: 28, isRead: false, needsStaff: false, run: unknownThreeTimes },
  { key: 'attended-customer-last', hoursAgo: 1, isRead: false, needsStaff: true, run: attendedLastByCustomer },
  { key: 'attended-staff-last', hoursAgo: 6, isRead: true, needsStaff: true, run: attendedLastByStaff },
  { key: 'attended-with-files', hoursAgo: 3, isRead: false, needsStaff: true, run: attendedWithFiles },
  { key: 'resolved', hoursAgo: 50, isRead: true, needsStaff: true, run: resolved },
  { key: 'resolved-with-files', hoursAgo: 76, isRead: true, needsStaff: true, run: resolvedWithFiles },
  { key: 'lodging-request', hoursAgo: 30, isRead: true, needsStaff: false, run: lodgingRequest },
  { key: 'event-request', hoursAgo: 52, isRead: true, needsStaff: false, run: eventRequest },
  { key: 'restaurant-order', hoursAgo: 20, isRead: true, needsStaff: false, run: restaurantOrder },
  { key: 'faq-keyword', hoursAgo: 70, isRead: true, needsStaff: false, run: async ({ chat }) => { await chat.say(GREETING); await chat.say('Tem vaga para o carro?'); if (await chat.offers(OPTION.THANKS)) await chat.pick(OPTION.THANKS); } },
  { key: 'faq-list', hoursAgo: 5, isRead: true, needsStaff: false, run: async ({ chat }) => { await chat.say(GREETING); await chat.pick(MENU.FAQ); await chat.pickFirst(); await chat.pick(OPTION.THANKS); } },
  { key: 'cancelled-midway', hoursAgo: 100, isRead: true, needsStaff: false, run: async ({ chat }) => { await chat.say(GREETING); await chat.pick(MENU.RESERVATION); await chat.pick(OPTION.EVENT); await chat.say('cancelar'); } },
  { key: 'menu-only', hoursAgo: 0.7, isRead: false, needsStaff: false, run: async ({ chat }) => { await chat.say(GREETING); } },
  { key: 'dropped-at-packages', hoursAgo: 8, isRead: false, needsStaff: false, run: lodgingToPackageList },
];
