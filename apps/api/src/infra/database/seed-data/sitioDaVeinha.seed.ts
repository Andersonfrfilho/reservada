// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessHoursEntry, SiteSettings } from '@/infra/database/schema';
import type { FaqInput, MenuOptionInput } from '@/modules/bot/botSettings.service';
import type { PackageInput } from '@/modules/catalog/packages.service';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

export const HOUSE_PACKAGE_NAME = 'Casa da Roça';
export const LEGACY_HOUSE_PACKAGE_NAME = 'Fim de semana na Casa da Roça';

const MONDAY_TO_SATURDAY = [1, 2, 3, 4, 5, 6];

export const SEED_TENANT = {
  name: 'Sítio da Véinha',
  timezone: BUSINESS_TIME_ZONE,
  businessHours: MONDAY_TO_SATURDAY.map((weekday): BusinessHoursEntry => ({ weekday, opensAt: '08:00', closesAt: '18:00' })),
};

export function buildSeedSiteSettings(params: { readonly reservationUrl: string }): SiteSettings {
  return {
    socialLinks: { instagram: 'https://www.instagram.com/sitiodaveinha/', whatsapp: '5535992353897' },
    metaPixelId: '',
    googleTagId: '',
    announcement: {
      isEnabled: true,
      title: 'Inauguração em 11 de dezembro! 🎉',
      message: 'O Sítio da Véinha abre as portas no dia 11/12, com um presente para quem chegar primeiro.',
      discountText: 'Desconto especial de inauguração',
      conditions: '',
      buttonLabel: 'Quero reservar',
      buttonUrl: params.reservationUrl,
      startsOn: '2026-11-25',
      endsOn: '2026-12-11',
    },
  };
}

export const SEED_MENU_OPTIONS: MenuOptionInput[] = [
  { title: '🏡 Hospedagem', description: 'Fim de semana na Casa da Roça', action: 'lodging_packages', replyText: '', position: 1, isPaused: false },
  { title: '🎉 Eventos e festas', description: 'Casamentos, aniversários e confraternizações', action: 'event_packages', replyText: '', position: 2, isPaused: false },
  { title: '🍲 Restaurante', description: 'Cardápio da cozinha da fazenda', action: 'restaurant_menu', replyText: '', position: 3, isPaused: false },
  { title: '🍽️ Pedido antecipado', description: 'Garanta seu prato com antecedência', action: 'advance_order', replyText: '', position: 4, isPaused: false },
  { title: '📝 Pedido de reserva', description: 'Peça sua data e a equipe confirma', action: 'reservation_request', replyText: '', position: 5, isPaused: false },
  { title: '🌐 Ver no site', description: 'Fotos, valores e detalhes na vitrine', action: 'site_link', replyText: '', position: 6, isPaused: false },
  { title: '❓ Dúvidas frequentes', description: 'Pet, cancelamento, som e mais', action: 'faq', replyText: '', position: 7, isPaused: false },
  { title: '🙋 Falar com a equipe', description: 'Atendimento com uma pessoa', action: 'human', replyText: '', position: 8, isPaused: false },
];

export const SEED_PACKAGES: PackageInput[] = [
  {
    category: 'lodging', name: HOUSE_PACKAGE_NAME, priceCents: 450_000, priceNote: 'sexta 10h a domingo 18h',
    includes: 'Casa da Roça com suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha e 4 vagas, mais acesso à Sede das 8h às 18h (piscina, sauna, ofurô e campo).',
    capacity: 'até 8 hóspedes', notes: 'Caução de R$ 800 a R$ 1.000. Pet bem-vindo na Casa da Roça.', position: 1, isPaused: false,
  },
  {
    category: 'event', name: 'Festa na Casa da Roça', priceCents: 250_000, priceNote: 'por dia, segunda a quinta (sexta a domingo: R$ 3.800)',
    includes: 'Casa da Roça para a sua festa, sem acesso à Sede.', capacity: 'até 60 convidados', notes: 'Caução de R$ 800 a R$ 1.000.', position: 2, isPaused: false,
  },
  {
    category: 'event', name: 'Evento pequeno na Sede', priceCents: 500_000, priceNote: 'segunda a quinta, 13h às 23h',
    includes: 'Área de eventos da Sede com piscina, campo e piso superior coberto.', capacity: 'até 60 convidados', notes: 'Caução de R$ 1.500.', position: 3, isPaused: false,
  },
  {
    category: 'event', name: 'Evento diurno com charrete e mini animais', priceCents: 500_000, priceNote: 'segunda a quinta, 8h às 18h',
    includes: 'Área de eventos da Sede com passeio de charrete e mini animais.', capacity: 'até 60 convidados', notes: 'Caução de R$ 1.500.', position: 4, isPaused: false,
  },
  {
    category: 'event', name: 'Festa de fim de semana na Sede', priceCents: 2_100_000, priceNote: 'fim de semana',
    includes: 'Área de eventos da Sede e os 5 chalés.', capacity: 'até 100 convidados', notes: 'Caução de R$ 2.500 a R$ 3.500.', position: 5, isPaused: false,
  },
  {
    category: 'event', name: 'Master', priceCents: 2_800_000, priceNote: 'fim de semana',
    includes: 'Área de eventos da Sede, os 5 chalés e o SPA.', capacity: 'até 200 convidados', notes: 'Caução de R$ 2.500 a R$ 3.500.', position: 6, isPaused: false,
  },
];

export const SEED_FAQ: FaqInput[] = [
  { question: 'Posso levar meu pet?', answer: 'Pode sim! 🐶 Pets são muito bem-vindos na Casa da Roça. Só pedimos que não entrem nas piscinas nem nos chalés.', keywords: ['pet', 'cachorro', 'cachorra', 'gato', 'animal', 'cao'], isActive: true, position: 1 },
  { question: 'Como garanto a minha data?', answer: 'A data só fica garantida depois da confirmação da nossa equipe 📝 Forma de pagamento combinada com a equipe na confirmação.', keywords: ['sinal', 'garantir', 'garanto', 'contrato', 'pagamento', 'pagar'], isActive: true, position: 2 },
  { question: 'Qual a política de cancelamento?', answer: 'Com mais de 60 dias, devolvemos 80% do valor pago ou damos carta de crédito integral por 12 meses. De 30 a 59 dias, retemos 50% do contrato. Com menos de 30 dias ou não comparecimento, não há devolução. Chuva não dá direito a reembolso 🌧️', keywords: ['cancelar', 'cancelamento', 'desistir', 'reembolso', 'devolucao', 'chuva'], isActive: true, position: 3 },
  { question: 'Posso trocar a data?', answer: 'Pode, uma única vez, com pelo menos 45 dias de antecedência 📅 Se a nova data for de outra faixa de preço, ajustamos o valor.', keywords: ['trocar data', 'remarcar', 'mudar data', 'alterar data', 'troca de data'], isActive: true, position: 4 },
  { question: 'Tem caução?', answer: 'Tem sim. A caução é devolvida depois da vistoria, em até 48 horas 🏡 O valor depende do pacote e aparece na descrição de cada um.', keywords: ['caucao', 'deposito', 'garantia'], isActive: true, position: 5 },
  { question: 'Até que horas pode ter som?', answer: 'Som moderado depois das 22h (23h de segunda a quinta) 🎶 Não são permitidos fogos com estampido nem confete metalizado.', keywords: ['som', 'musica', 'barulho', 'fogos', 'dj', 'banda'], isActive: true, position: 6 },
  { question: 'Onde fica o sítio?', answer: 'Estamos em Ibiraci, Minas Gerais 📍 Peça a localização para a nossa equipe que mandamos o link do mapa.', keywords: ['onde fica', 'endereco', 'localizacao', 'como chegar', 'ibiraci', 'mapa'], isActive: true, position: 7 },
  { question: 'Como funciona o restaurante?', answer: 'Nosso restaurante está em fase de abertura e atende com pedido antecipado 🍲 Faça seu pedido com pelo menos 1 dia de antecedência para a cozinha preparar tudo com carinho.', keywords: ['restaurante', 'almoco', 'jantar', 'comida'], isActive: true, position: 8 },
  { question: 'Posso levar mais convidados?', answer: 'Cada pacote tem a sua capacidade e os espaços são separados. Convidado excedente é cobrado à parte 👥 Nossa equipe te ajuda a escolher o pacote certo.', keywords: ['convidados a mais', 'excedente', 'mais pessoas', 'capacidade'], isActive: true, position: 9 },
];
