// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Example data for the panel's operations screens (housekeeping, stock, purchases).
(function (global) {
  'use strict';

  const V = global.Veinha;

  const INVENTORY_CATEGORIES = [
    { id: 'linen', label: 'Enxoval', icon: 'bed' },
    { id: 'amenities', label: 'Amenities', icon: 'sparkles' },
    { id: 'cleaning', label: 'Limpeza', icon: 'droplet' },
    { id: 'kitchen', label: 'Cozinha e restaurante', icon: 'utensils' },
    { id: 'events', label: 'Eventos', icon: 'party' }
  ];

  const INVENTORY = [
    { id: 'pillow', category: 'linen', name: 'Travesseiro com capa', quantity: 26, minimum: 20, unit: 'un', location: 'Rouparia da Sede' },
    { id: 'blanket', category: 'linen', name: 'Cobertor', quantity: 18, minimum: 16, unit: 'un', location: 'Rouparia da Sede' },
    { id: 'sheet', category: 'linen', name: 'Jogo de lençol (chalés)', quantity: 9, minimum: 12, unit: 'jogo', location: 'Rouparia da Sede' },
    { id: 'towel', category: 'linen', name: 'Toalha de banho (chalés)', quantity: 14, minimum: 20, unit: 'un', location: 'Rouparia da Sede' },
    { id: 'soap', category: 'amenities', name: 'Sabonete', quantity: 80, minimum: 40, unit: 'un', location: 'Almoxarifado' },
    { id: 'shampoo', category: 'amenities', name: 'Shampoo', quantity: 22, minimum: 30, unit: 'un', location: 'Almoxarifado' },
    { id: 'paper', category: 'amenities', name: 'Papel higiênico', quantity: 64, minimum: 48, unit: 'rolo', location: 'Almoxarifado' },
    { id: 'detergent', category: 'cleaning', name: 'Detergente', quantity: 6, minimum: 8, unit: 'L', location: 'Depósito de limpeza' },
    { id: 'disinfectant', category: 'cleaning', name: 'Desinfetante', quantity: 12, minimum: 10, unit: 'L', location: 'Depósito de limpeza' },
    { id: 'trash-bag', category: 'cleaning', name: 'Saco de lixo 100 L', quantity: 40, minimum: 50, unit: 'un', location: 'Depósito de limpeza' },
    { id: 'firewood', category: 'kitchen', name: 'Lenha', quantity: 3, minimum: 4, unit: 'm³', location: 'Galpão' },
    { id: 'coffee', category: 'kitchen', name: 'Café em grão', quantity: 7, minimum: 5, unit: 'kg', location: 'Despensa do restaurante' },
    { id: 'table', category: 'events', name: 'Mesa redonda', quantity: 24, minimum: 20, unit: 'un', location: 'Depósito de eventos' },
    { id: 'chair', category: 'events', name: 'Cadeira', quantity: 180, minimum: 200, unit: 'un', location: 'Depósito de eventos' }
  ];

  const MOVEMENTS = [
    { when: 'hoje, 10:12', itemId: 'towel', kind: 'out', quantity: 6, note: 'Limpeza do Chalé 3 (check-out)' },
    { when: 'hoje, 09:40', itemId: 'soap', kind: 'out', quantity: 4, note: 'Reposição do Chalé 1' },
    { when: 'ontem, 17:05', itemId: 'chair', kind: 'loss', quantity: 2, note: 'Quebradas no evento E-0210' },
    { when: 'ontem, 11:30', itemId: 'coffee', kind: 'in', quantity: 5, note: 'Pedido PC-031 recebido' }
  ];

  const PURCHASE_ORDERS = [
    { id: 'PC-034', supplier: 'Atacado Franca', status: 'sent', date: '20/11', lines: [{ itemId: 'sheet', quantity: 8, unitPrice: 89 }, { itemId: 'towel', quantity: 12, unitPrice: 32 }] },
    { id: 'PC-033', supplier: 'Limpa Tudo Ibiraci', status: 'draft', date: '21/11', lines: [{ itemId: 'detergent', quantity: 10, unitPrice: 9.5 }, { itemId: 'trash-bag', quantity: 100, unitPrice: 0.6 }] },
    { id: 'PC-031', supplier: 'Torrefação da Serra', status: 'received', date: '18/11', lines: [{ itemId: 'coffee', quantity: 5, unitPrice: 62 }] },
    { id: 'PC-029', supplier: 'Locadora Festa Bela', status: 'cancelled', date: '10/11', lines: [{ itemId: 'chair', quantity: 40, unitPrice: 4 }] }
  ];

  const HOUSEKEEPING_STATUSES = [
    { id: 'dirty', label: 'Suja', icon: 'x-circle' },
    { id: 'cleaning', label: 'Em limpeza', icon: 'refresh' },
    { id: 'clean', label: 'Limpa', icon: 'check' },
    { id: 'inspected', label: 'Vistoriada', icon: 'check-circle' }
  ];

  const HOUSEKEEPING_TASKS = [
    { id: 'hk-1', place: 'Chalé 3', kind: 'chalet', status: 'dirty', assignee: 'Rosa', origin: 'Check-out 11h', due: 'hoje 14h', hoursLeft: 2, day: 'today' },
    { id: 'hk-2', place: 'Chalé 1', kind: 'chalet', status: 'cleaning', assignee: 'Cida', origin: 'Check-out 11h', due: 'hoje 16h', hoursLeft: 4, day: 'today' },
    { id: 'hk-3', place: 'Casa da Roça', kind: 'house', status: 'clean', assignee: 'Rosa', origin: 'Saída dom 18h', due: 'sex 10h', hoursLeft: 96, day: 'today' },
    { id: 'hk-4', place: 'Sede: salão e varanda', kind: 'sede', status: 'inspected', assignee: 'Equipe', origin: 'Fim do evento E-0210', due: 'qui 13h', hoursLeft: 70, day: 'today' },
    { id: 'hk-5', place: 'Chalé 5', kind: 'chalet', status: 'dirty', assignee: 'Cida', origin: 'Check-out 11h', due: 'qua 14h', hoursLeft: 50, day: 'week' },
    { id: 'hk-6', place: 'Chalé 4', kind: 'chalet', status: 'dirty', assignee: 'Rosa', origin: 'Check-out 11h', due: 'sex 14h', hoursLeft: 100, day: 'week' }
  ];

  // Inspection checklist from the client's rental document (the Casa da Roça has no bunk bed, so it is left out).
  const CHECKLISTS = {
    house: [
      ['Quartos e mezanino', 'Colchões, camas, sofá-cama, travesseiros com capas e cobertores básicos, sem manchas ou rasgos.'],
      ['Cozinha e fogão a lenha', 'Testar fogão a gás, forno e micro-ondas; contar pratos, talheres, copos e panelas; chapa do fogão a lenha limpa.'],
      ['Varanda, jogos e home office', 'Mesa e 12 cadeiras, jogos de salão inteiros e roteador Wi-Fi funcionando.'],
      ['Banheiros (suíte japonesa e social)', 'Descarga, chuveiros elétricos, torneiras, espelhos e nada entupido.'],
      ['Área externa e limites', 'Gramado sem lixo ou bitucas e isolamento com a Sede respeitado (em festas).']
    ],
    chalet: [
      ['Chaves e fechaduras', 'Entrega e devolução das 5 chaves e cópias; trancas de portas e janelas funcionando.'],
      ['Camas, enxoval e mobiliário', 'Colchões, roupa de cama e banho (quando inclusa), luminárias e tomadas, sem manchas ou queimaduras.'],
      ['Banheiros e climatização', 'Chuveiros, descargas, frigobares e controles de ar-condicionado ou ventiladores.']
    ],
    sede: [
      ['Piso superior e mobiliário de festa', 'Quantidade e estado de mesas e cadeiras (até 60 nos pacotes de semana); paredes e madeiramento sem pregos ou fitas.'],
      ['Piscina, sauna, ofurô e sala SPA', 'Qualidade da água, bombas e aquecedores, espreguiçadeiras, sem copos de vidro quebrados.'],
      ['Campo, gramados e estacionamento', 'Lixo de fornecedores e buffet recolhido, sem confetes metalizados ou restos de fogos.']
    ],
    closing: [
      ['Avarias com foto', 'Registrar as avarias com foto antes da saída do cliente.'],
      ['Termo de encerramento', 'Assinar o termo para devolver a caução em até 48 h.']
    ]
  };
  const CHECKLIST_TIP = 'Na entrada, caminhada de até 10 min com o responsável mostrando disjuntores, aquecimento e SPA e os limites do terreno. Na saída, peça ao cliente para avisar 30 min antes, para o gerente conferir na presença dele e liberar a caução.';

  const DAMAGES = [
    { id: 'AV-07', place: 'Chalé 4', description: 'Lâmpada do banheiro queimada', estimate: 25, deposit: 'Não cobrar', when: 'ontem' },
    { id: 'AV-06', place: 'Casa da Roça', description: 'Taça quebrada', estimate: 40, deposit: 'Descontar da caução', when: '15/11' }
  ];

  V.panelOps = { INVENTORY_CATEGORIES, INVENTORY, MOVEMENTS, PURCHASE_ORDERS, HOUSEKEEPING_STATUSES, HOUSEKEEPING_TASKS, CHECKLISTS, CHECKLIST_TIP, DAMAGES };
  V.findInventoryItem = (itemId) => INVENTORY.find((item) => item.id === itemId);
}(window));
