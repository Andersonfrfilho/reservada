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

  const SERVICE_PRODUCTS = [
    { id: 'lunch', category: 'restaurant', name: 'Almoço no fogão a lenha', price: 89, unit: 'por pessoa', capacity: 60, openDays: WEEKEND, icon: 'utensils', photo: 'restaurante-fogao-a-lenha' },
    { id: 'dinner', category: 'restaurant', name: 'Jantar de sábado', price: 119, unit: 'por pessoa', capacity: 40, openDays: [6], icon: 'moon', photo: 'restaurante-salao-mesas' },
    { id: 'tea', category: 'restaurant', name: 'Café colonial (visitante)', price: 69, unit: 'por pessoa', capacity: 30, openDays: [0, 6], icon: 'coffee' },
    { id: 'horse', category: 'extras', name: 'Cavalgada guiada', price: 150, unit: 'por pessoa', capacity: 6, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'compass' },
    { id: 'romance', category: 'extras', name: 'Decoração romântica', price: 220, unit: 'por estadia', capacity: 2, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'heart' },
    { id: 'pet', category: 'extras', name: 'Taxa pet', price: 60, unit: 'por noite', capacity: 3, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'paw' },
    { id: 'late', category: 'extras', name: 'Late checkout (até 15h)', price: 120, unit: 'por estadia', capacity: 2, openDays: [0, 1, 2, 3, 4, 5, 6], icon: 'clock' }
  ];

  function serviceBookedOn(product, date) {
    const seed = (date.getDate() * 7 + product.id.length * 13 + date.getMonth() * 3) % 10;
    return Math.min(product.capacity, Math.round((product.capacity * seed) / 9));
  }

  function lodgingProducts() {
    return [
      ...V.units.map((unit) => ({ id: unit.id, category: 'lodging', name: unit.name, price: unit.price, unit: 'por noite', capacity: 1, photo: unit.id, detail: `Até ${unit.capacity} pessoas` })),
      { id: V.eventSpace.id, category: 'events', name: V.eventSpace.name, price: V.panelModules?.eventPrice ?? 18500, unit: 'por diária', capacity: 1, photo: 'eventos', detail: 'Até 200 convidados' }
    ];
  }

  function availabilityFor(product, date) {
    if (product.category === 'lodging') return V.isNightBusy(product.id, date) ? { state: 'full', free: 0 } : { state: 'free', free: 1 };
    if (product.category === 'events') return V.diffInDays(date, V.dayDate(V.eventDay)) === 0 ? { state: 'full', free: 0 } : { state: 'free', free: 1 };
    if (!product.openDays.includes(date.getDay())) return { state: 'closed', free: 0 };
    const free = product.capacity - serviceBookedOn(product, date);
    if (free <= 0) return { state: 'full', free: 0 };
    return { state: free <= Math.ceil(product.capacity / 4) ? 'few' : 'free', free };
  }

  V.panelModules = { eventPrice: 18500, ROLES, PERMISSIONS, USERS, AUDIT_LOG, PRODUCT_CATEGORIES, SERVICE_PRODUCTS, lodgingProducts, availabilityFor };
}(window));
