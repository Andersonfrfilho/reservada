// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  const ROLES = [
    { id: 'owner', label: 'Dono', icon: 'key', description: 'Acesso total, inclusive usuários e valores.' },
    { id: 'manager', label: 'Gerente', icon: 'briefcase', description: 'Opera a pousada e o catálogo; não mexe em usuários.' },
    { id: 'front-desk', label: 'Recepção', icon: 'headset', description: 'Reservas, conversas e check-in; não vê o faturamento.' },
    { id: 'finance', label: 'Financeiro', icon: 'wallet', description: 'Pagamentos, estornos e relatórios.' }
  ];

  const PERMISSIONS = [
    { id: 'agenda', label: 'Ver agenda', roles: ['owner', 'manager', 'front-desk', 'finance'] },
    { id: 'bookings', label: 'Criar e alterar reservas', roles: ['owner', 'manager', 'front-desk'] },
    { id: 'block', label: 'Bloquear datas', roles: ['owner', 'manager'] },
    { id: 'conversations', label: 'Responder conversas', roles: ['owner', 'manager', 'front-desk'] },
    { id: 'payments', label: 'Ver valores e pagamentos', roles: ['owner', 'manager', 'finance'] },
    { id: 'refunds', label: 'Estornar pagamento', roles: ['owner', 'finance'] },
    { id: 'products', label: 'Editar produtos e preços', roles: ['owner', 'manager'] },
    { id: 'users', label: 'Gerenciar usuários', roles: ['owner'] }
  ];

  const USERS = [
    { id: 'u1', name: 'Douglas', contact: 'douglas@sitiodaveinha.demo', role: 'owner', status: 'active', lastAccess: 'agora', twoFactor: true },
    { id: 'u2', name: 'Carla Mendes', contact: 'carla@sitiodaveinha.demo', role: 'manager', status: 'active', lastAccess: 'há 20 min', twoFactor: true },
    { id: 'u3', name: 'Joana Ribeiro', contact: '(35) •••••-4410', role: 'front-desk', status: 'active', lastAccess: 'há 2 h', twoFactor: false },
    { id: 'u4', name: 'Pedro Alves', contact: '(35) •••••-9032', role: 'front-desk', status: 'invited', lastAccess: 'convite enviado ontem', twoFactor: false },
    { id: 'u5', name: 'Lúcia Faria', contact: 'financeiro@sitiodaveinha.demo', role: 'finance', status: 'active', lastAccess: 'há 3 dias', twoFactor: true },
    { id: 'u6', name: 'Rafael Costa', contact: '(35) •••••-1187', role: 'front-desk', status: 'inactive', lastAccess: 'há 2 meses', twoFactor: false }
  ];

  const AUDIT_LOG = [
    { actor: 'Carla Mendes', icon: 'lock', action: 'Bloqueou o Chalé 3 (manutenção do telhado)', when: 'hoje, 09:12' },
    { actor: 'Joana Ribeiro', icon: 'message', action: 'Assumiu a conversa de Renata Campos', when: 'hoje, 08:47' },
    { actor: 'Lúcia Faria', icon: 'refresh', action: 'Estornou R$ 345,60 da reserva R-1039', when: 'ontem, 17:30' },
    { actor: 'Douglas', icon: 'edit', action: 'Mudou a diária do Chalé 4 de R$ 450 para R$ 480', when: 'ontem, 11:05' },
    { actor: 'Douglas', icon: 'user', action: 'Convidou Pedro Alves como Recepção', when: 'ontem, 10:58' },
    { actor: 'Sistema', icon: 'shield', action: 'Bloqueou login após 5 tentativas erradas (Rafael Costa)', when: '12/11, 22:14' }
  ];

  const WEEKEND = [5, 6, 0];
  const PRODUCT_CATEGORIES = [
    { id: 'lodging', label: 'Hospedagem', icon: 'bed' },
    { id: 'events', label: 'Eventos', icon: 'party' },
    { id: 'restaurant', label: 'Restaurante', icon: 'utensils' },
    { id: 'extras', label: 'Extras', icon: 'sparkles' }
  ];

  // Restaurant and extras are example data: the client's document does not list them.
  const SERVICE_PRODUCTS = [
    { id: 'lunch', category: 'restaurant', name: 'Almoço no fogão a lenha', price: 89, unit: 'por pessoa', capacity: 60, openDays: WEEKEND, icon: 'utensils', photo: 'restaurante-fogao-a-lenha' },
    { id: 'dinner', category: 'restaurant', name: 'Jantar de sábado', price: 119, unit: 'por pessoa', capacity: 40, openDays: [6], icon: 'moon', photo: 'restaurante-salao-mesas' },
    { id: 'tea', category: 'restaurant', name: 'Café colonial (visitante)', price: 69, unit: 'por pessoa', capacity: 30, openDays: [0, 6], icon: 'coffee' },
    { id: 'horse', category: 'extras', name: 'Cavalgada guiada', price: 150, unit: 'por pessoa', capacity: 6, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'compass' },
    { id: 'romance', category: 'extras', name: 'Decoração romântica', price: 220, unit: 'por estadia', capacity: 2, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'heart' },
    { id: 'pet', category: 'extras', name: 'Taxa pet', price: 60, unit: 'por noite', capacity: 3, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'paw', note: 'Revisar: na Casa da Roça o pet não paga taxa e nos chalés não é permitido' },
    { id: 'late', category: 'extras', name: 'Late checkout (até 15h)', price: 120, unit: 'por estadia', capacity: 2, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'clock' }
  ];

  function serviceBookedOn(product, date) {
    const seed = (date.getDate() * 7 + product.id.length * 13 + date.getMonth() * 3) % 10;
    return Math.min(product.capacity, Math.round((product.capacity * seed) / 9));
  }

  const EVENT_PRODUCTS = [
    { id: 'evento-semana', category: 'events', name: 'Evento de dia de semana', price: 5000, unit: 'por evento (seg a qui)', capacity: 1, photo: 'ponei', detail: 'Até 60 convidados', days: [1, 2, 3, 4] },
    { id: 'evento-fim-de-semana', category: 'events', name: 'Evento de fim de semana', price: 21000, unit: 'por evento (sex a dom)', capacity: 1, photo: 'piscina-natural-fogueira', detail: 'Até 100 convidados', days: [5, 6, 0] },
    { id: 'evento-master', category: 'events', name: 'Evento Master', price: 28000, unit: 'por evento', capacity: 1, photo: 'lago-chafariz', detail: 'Até 200 convidados', days: [0, 1, 2, 3, 4, 5, 6] },
    { id: 'festa-casa-da-roca', category: 'events', name: 'Festa na Casa da Roça', price: 2500, unit: 'seg a qui (sex a dom R$ 3.800)', capacity: 1, photo: 'casa', detail: 'Até 60 convidados', days: [0, 1, 2, 3, 4, 5, 6] }
  ];

  function lodgingProducts() {
    return [
      ...V.units.map((unit) => (unit.kind === 'house'
        ? { id: unit.id, category: 'lodging', name: unit.name, price: 4500, unit: 'pacote sex 10h → dom 18h', capacity: 1, photo: unit.id, detail: `Até ${unit.capacity} hóspedes` }
        : { id: unit.id, category: 'lodging', name: unit.name, price: unit.price, unit: 'por noite', capacity: 1, photo: unit.id, detail: `Até ${unit.capacity} pessoas` })),
      ...EVENT_PRODUCTS
    ];
  }

  function availabilityFor(product, date) {
    if (product.category === 'lodging') return V.isNightBusy(product.id, date) ? { state: 'full', free: 0 } : { state: 'free', free: 1 };
    if (product.category === 'events' && !product.days.includes(date.getDay())) return { state: 'closed', free: 0 };
    if (product.category === 'events') return V.diffInDays(date, V.dayDate(V.eventDay)) === 0 ? { state: 'full', free: 0 } : { state: 'free', free: 1 };
    if (!product.openDays.includes(date.getDay())) return { state: 'closed', free: 0 };
    const free = product.capacity - serviceBookedOn(product, date);
    if (free <= 0) return { state: 'full', free: 0 };
    return { state: free <= Math.ceil(product.capacity / 4) ? 'few' : 'free', free };
  }

  V.panelModules = { eventPrice: 18500, ROLES, PERMISSIONS, USERS, AUDIT_LOG, PRODUCT_CATEGORIES, SERVICE_PRODUCTS, lodgingProducts, availabilityFor };
}(window));
