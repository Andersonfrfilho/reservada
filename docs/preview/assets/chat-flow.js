(function (global) {
  'use strict';

  const V = global.Veinha;

  const MENU_OPTIONS = [
    { id: 'menu:stay', label: 'Hospedagem', description: 'Casa da Roça e chalés' },
    { id: 'menu:restaurant', label: 'Restaurante', description: 'Fogão a lenha, almoço e jantar' },
    { id: 'menu:events', label: 'Casamentos e eventos', description: 'Espaço para até 200 pessoas' },
    { id: 'menu:human', label: 'Falar com atendente', description: 'Chamar a nossa equipe' }
  ];

  const BACK_TO_MENU = { id: 'menu:back', label: 'Voltar ao menu' };
  const HUMAN_OPTION = { id: 'menu:human', label: 'Falar com atendente' };

  const NOTES = {
    menu: {
      title: 'O atendimento começa sozinho',
      bullets: [
        'O cliente escreveu fora do horário comercial e o robô respondeu em segundos.',
        'As opções chegam em lista, no formato oficial do WhatsApp Business.',
        'Ninguém da equipe precisou parar o que estava fazendo.'
      ]
    },
    dates: {
      title: 'Perguntas curtas, com botões',
      bullets: [
        'O robô entendeu que é hospedagem e perguntou só o necessário.',
        'As datas sugeridas já partem do próximo fim de semana, e o próximo feriado prolongado aparece junto.',
        'Cliente toca em vez de digitar: menos erro, menos desistência.'
      ]
    },
    guests: {
      title: 'O grupo define as unidades',
      bullets: [
        'O número de pessoas filtra só as unidades que comportam o grupo.',
        'Crianças entram na conta de capacidade.',
        'Cada resposta vai para o resumo que a equipe vê no painel.'
      ]
    },
    units: {
      title: 'Disponibilidade em tempo real',
      bullets: [
        'O robô consultou a agenda em tempo real.',
        'O valor total é calculado sozinho; fim de semana e feriado têm acréscimo de 20%.',
        'Só aparecem unidades livres: não existe reserva em duplicidade.'
      ]
    },
    others: {
      title: 'Alternativas sem perguntar de novo',
      bullets: [
        'As outras opções aparecem já com o preço total da estadia.',
        'O cliente compara e decide sem sair da conversa.',
        'A unidade sugerida continua a um toque de distância.'
      ]
    },
    pix: {
      title: 'Unidade segurada, aguardando o Pix',
      bullets: [
        'O robô bloqueou a unidade por 24 horas enquanto o Pix não chega.',
        'O sinal de 30% é calculado e o Pix copia-e-cola gerado na hora.',
        'No painel, essa reserva aparece em âmbar, com contagem regressiva.'
      ]
    },
    payment: {
      title: 'O cliente escolhe como pagar',
      bullets: [
        'Pix, cartão de crédito ou débito, boleto ou transferência (formas além do Pix a confirmar), no mesmo fluxo.',
        'Boleto só aparece quando a entrada é daqui a 7 dias ou mais.',
        'A unidade fica segurada enquanto o pagamento não chega.'
      ]
    },
    card: {
      title: 'Cartão por link seguro',
      bullets: [
        'O cliente paga na página do provedor de pagamento (parcelas a confirmar).',
        'O sítio nunca vê nem guarda o número do cartão.',
        'A aprovação chega sozinha e confirma a reserva.'
      ]
    },
    boleto: {
      title: 'Boleto com prazo controlado',
      bullets: [
        'A linha digitável sai na hora, com vencimento em 2 dias.',
        'A unidade fica segurada até o vencimento.',
        'Se o boleto não for pago, a unidade volta para a agenda sozinha.'
      ]
    },
    plan: {
      title: 'Sinal ou valor total',
      bullets: [
        'Em qualquer forma de pagamento, o cliente escolhe pagar só o sinal ou tudo de uma vez.',
        'Com o sinal, o saldo vence 7 dias úteis antes da chegada e o robô cobra sozinho.',
        'Entrada em menos de 7 dias úteis: só o valor total aparece.'
      ]
    },
    transfer: {
      title: 'Transferência conferida pela equipe',
      bullets: [
        'O cliente recebe os dados da conta e envia o comprovante na conversa.',
        'Uma pessoa confere no painel e confirma a reserva em até 24 horas.',
        'Sem comprovante conferido no prazo, a unidade volta para a agenda.'
      ]
    },
    paid: {
      title: 'Pagamento conferido automaticamente',
      bullets: [
        'O Pix foi reconhecido sem precisar de comprovante por print.',
        'Na agenda, a reserva virou verde e o dono recebeu o aviso.',
        'O cliente recebe horários e política de cancelamento na hora.'
      ]
    },
    restaurant: {
      title: 'Dúvidas comuns resolvidas na hora',
      bullets: [
        'Horários e cardápio respondidos sem ocupar a equipe.',
        'Quem quer algo fora do roteiro pode chamar uma pessoa.',
        'As perguntas mais frequentes viram relatório para o dono.'
      ]
    },
    eventType: {
      title: 'Evento é venda de alto valor',
      bullets: [
        'O robô trata casamentos com um roteiro próprio, mais cuidadoso.',
        'Tipo, data e número de convidados são coletados em poucos toques.',
        'Nada de ficar sem resposta num contato que vale muito.'
      ]
    },
    eventDate: {
      title: 'Datas conferidas na agenda',
      bullets: [
        'As datas sugeridas são sábados livres, sem choque com outros eventos.',
        'O espaço de eventos bloqueia o sítio inteiro naquele dia.',
        'A equipe só recebe o contato depois de qualificado.'
      ]
    },
    eventGuests: {
      title: 'Porte do evento',
      bullets: [
        'A faixa de convidados ajuda a equipe a montar o orçamento.',
        'Eventos grandes sobem na fila do painel automaticamente.',
        'O cliente sente que está sendo atendido, não preenchendo formulário.'
      ]
    },
    handoff: {
      title: 'Passagem para a equipe, sem perder nada',
      bullets: [
        'A equipe recebe a conversa já com tipo, data e convidados.',
        'No painel, o contato aparece no topo da fila, marcado como qualificado.',
        'O cliente recebe o prazo de retorno: até 1 hora útil.'
      ]
    }
  };

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  }

  function richText(text) {
    return escapeHtml(text).replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
  }

  function pluralize(count, singular, plural) {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  function describePeople(adults, children) {
    const adultsLabel = pluralize(adults, 'adulto', 'adultos');
    if (children === 0) return adultsLabel;
    return `${adultsLabel} e ${pluralize(children, 'criança', 'crianças')}`;
  }

  function buildPixCode(amount) {
    const value = amount.toFixed(2);
    const length = String(value.length).padStart(2, '0');
    return `00020126580014BR.GOV.BCB.PIX0136a8f3c1d2-0000-4000-9000-demo00000000520400005303986540${length}${value}5802BR5913SITIO DA VEINHA6007IBIRACI62070503***6304D1F9`;
  }

  function createDateChoices() {
    const start = V.scenario.start;
    return [
      { checkIn: start, checkOut: V.addDays(start, 2) },
      { checkIn: V.addDays(start, 7), checkOut: V.addDays(start, 9) },
      { checkIn: V.addDays(start, 10), checkOut: V.addDays(start, 13) }
    ];
  }

  const UNITS_PER_PAGE = 3;

  function describeRange(choice) {
    const nights = V.diffInDays(choice.checkIn, choice.checkOut);
    const prefix = choice.holidayName ? `Feriado: ${choice.holidayName} · ` : '';
    return `${prefix}${V.formatShortDate(choice.checkIn)} a ${V.formatShortDate(choice.checkOut)} · ${pluralize(nights, 'noite', 'noites')}`;
  }

  function createEventDateChoices() {
    const firstSaturday = V.addDays(V.scenario.start, 29);
    return [0, 14, 28].map((offset) => V.addDays(firstSaturday, offset));
  }

  const EVENT_KINDS = [
    { id: 'wedding', label: 'Casamento' },
    { id: 'birthday', label: 'Aniversário' },
    { id: 'corporate', label: 'Evento corporativo' }
  ];

  const EVENT_SIZES = [
    { id: 'small', label: 'Até 50 pessoas' },
    { id: 'medium', label: '50 a 100 pessoas' },
    { id: 'large', label: '100 a 200 pessoas' }
  ];

  function createFlow() {
    const dateChoices = [...createDateChoices(), ...V.listHolidayStays(4).filter((stay) => stay.freeUnits > 0).slice(0, 1)];
    const eventDates = createEventDateChoices();
    let state;
    let lastOptions;

    function reset() {
      state = { choice: null, adults: 0, children: 0, unitId: null, featuredId: null, eventKind: null, eventDate: null };
      lastOptions = [];
    }

    function makeTurn(messages, options, notes, optionStyle) {
      lastOptions = options;
      return { messages, options, notes, optionStyle: optionStyle ?? 'buttons' };
    }

    function text(content) {
      return { kind: 'text', text: content };
    }

    function begin(params) {
      reset();
      const greeting = params && params.source === 'whatsapp'
        ? 'Olá! Que bom ter você por aqui. Eu sou o assistente do *Sítio da Véinha* e posso ver agora se tem chalé livre para o feriado. O que você precisa?'
        : 'Olá! Eu sou o assistente do *Sítio da Véinha*. Posso te ajudar a reservar em poucos toques. O que você precisa?';
      return makeTurn([text(greeting)], MENU_OPTIONS, NOTES.menu, 'list');
    }

    function showMenu() {
      reset();
      return makeTurn([text('Claro! Em que mais posso ajudar?')], MENU_OPTIONS, NOTES.menu, 'list');
    }

    function askDates() {
      const options = dateChoices.map((choice, index) => ({ id: `dates:${index}`, label: describeRange(choice) }));
      return makeTurn([text('Que bom! Para quais datas você quer se hospedar? Toque em uma das sugestões.')], options, NOTES.dates);
    }

    function askGuests(index) {
      state.choice = dateChoices[index];
      const options = [
        { id: 'guests:2:0', label: '2 adultos' },
        { id: 'guests:2:2', label: '2 adultos e 2 crianças' },
        { id: 'guests:4:0', label: '4 adultos' }
      ];
      return makeTurn([text('Perfeito. Quantas pessoas vão?')], options, NOTES.guests);
    }

    function listFreeUnits() {
      const { choice } = state;
      return V.listAvailableUnits({
        checkInISO: V.toISO(choice.checkIn),
        checkOutISO: V.toISO(choice.checkOut),
        guests: state.adults + state.children
      });
    }

    function describeStayRow(entry) {
      const weekendNote = entry.stay.weekendNights > 0 ? ' · fim de semana ou feriado' : '';
      return { unitId: entry.unit.id, name: entry.unit.name, detail: `${pluralize(entry.stay.nights, 'noite', 'noites')}${weekendNote}`, price: V.formatBRL(entry.stay.total) };
    }

    function buildUnitOption(entry) {
      return { id: `unit:${entry.unit.id}`, label: entry.unit.name, description: `${pluralize(entry.stay.nights, 'noite', 'noites')} · ${V.formatBRL(entry.stay.total)}` };
    }

    function orderFreeUnits() {
      const free = listFreeUnits();
      const featured = free.find((entry) => entry.unit.id === V.FEATURED_UNIT_ID) ?? free[0];
      return featured ? [featured, ...free.filter((entry) => entry !== featured)] : [];
    }

    function showUnits(adults, children) {
      state.adults = adults;
      state.children = children;
      const ordered = orderFreeUnits();
      if (ordered.length === 0) {
        return makeTurn([text('Poxa, para essas datas estamos sem unidade livre para o seu grupo. Chamo a equipe para achar uma alternativa?')], [HUMAN_OPTION, BACK_TO_MENU], NOTES.units);
      }
      state.featuredId = ordered[0].unit.id;
      const shown = ordered.slice(0, UNITS_PER_PAGE);
      const intro = `Consultei a agenda em tempo real. Para *${describeRange(state.choice)}* (${describePeople(adults, children)}), estas unidades estão livres:`;
      const question = shown.length > 1 ? 'Qual você quer reservar? Toque na unidade.' : `Quer que eu segure ${shown[0].unit.kind === 'house' ? 'a' : 'o'} *${shown[0].unit.name}* para você?`;
      const options = shown.map(buildUnitOption);
      if (ordered.length > UNITS_PER_PAGE) options.push({ id: 'others', label: `Ver mais ${ordered.length - UNITS_PER_PAGE}` });
      return makeTurn([text(intro), { kind: 'units', rows: shown.map(describeStayRow) }, text(question)], options, NOTES.units, options.length > 3 ? 'list' : 'buttons');
    }

    function showOthers() {
      const rest = orderFreeUnits().slice(UNITS_PER_PAGE);
      if (rest.length === 0) return showUnits(state.adults, state.children);
      const options = [...rest.map(buildUnitOption), { id: `guests:${state.adults}:${state.children}`, label: 'Voltar às primeiras' }];
      return makeTurn([text('Estas também estão livres:'), { kind: 'units', rows: rest.map(describeStayRow) }, text('Qual você prefere?')], options, NOTES.others, options.length > 3 ? 'list' : 'buttons');
    }

    function showReservation(unitId) {
      state.unitId = unitId;
      const { choice } = state;
      const unit = V.findUnit(unitId);
      const stay = V.calculateStay(unitId, V.toISO(choice.checkIn), V.toISO(choice.checkOut));
      state.stay = stay;
      const summary = {
        kind: 'receipt',
        title: 'Resumo da reserva',
        rows: [
          ['Unidade', unit.name],
          ['Entrada', `${V.formatWeekdayDate(choice.checkIn)} · ${V.stayTermsFor(unitId).checkInLabel}`],
          ['Saída', `${V.formatWeekdayDate(choice.checkOut)} · ${V.stayTermsFor(unitId).checkOutLabel}`],
          ['Hóspedes', describePeople(state.adults, state.children)],
          ['Valor total', V.formatBRL(stay.total)]
        ]
      };
      const held = `Segurei ${unit.kind === 'house' ? 'a' : 'o'} *${unit.name}* para você.`;
      const unitCard = { kind: 'unit', unitId, name: unit.name, detail: `${pluralize(stay.nights, 'noite', 'noites')} · ${describePeople(state.adults, state.children)}`, price: V.formatBRL(stay.total) };
      if (!V.canPayDeposit(V.toISO(choice.checkIn))) {
        state.plan = V.PAYMENT_PLANS.TOTAL;
        const note = `A entrada é em menos de 7 dias úteis, então o pagamento é do valor total: *${V.formatBRL(stay.total)}*. Como prefere pagar?`;
        return makeTurn([unitCard, summary, text(held), text(note)], methodOptions(), NOTES.payment, 'list');
      }
      const due = V.formatWeekdayDate(V.balanceDueDate(V.toISO(choice.checkIn)));
      const question = `Quer pagar só o sinal agora (saldo até *${due}*) ou o valor total?`;
      const plans = [{ id: 'plan:deposit', label: `Sinal · ${V.formatBRL(stay.deposit)}` }, { id: 'plan:total', label: `Total · ${V.formatBRL(stay.total)}` }];
      return makeTurn([unitCard, summary, text(held), text(question)], plans, NOTES.plan);
    }

    function methodOptions() {
      const checkInISO = V.toISO(state.choice.checkIn);
      return V.PAYMENT_METHODS.filter((method) => V.isPaymentMethodAvailable(method.id, checkInISO)).map((method) => ({ id: `pay:${method.id}`, label: method.short }));
    }

    function askMethod(plan) {
      state.plan = plan;
      const charge = V.chargeFor({ stay: state.stay, plan });
      return makeTurn([text(`${charge.label}: *${V.formatBRL(charge.amount)}*. Como prefere pagar?`)], methodOptions(), NOTES.payment, 'list');
    }

    function showPayment(methodId) {
      state.paymentMethod = methodId;
      const { stay } = state;
      const charge = V.chargeFor({ stay, plan: state.plan });
      const paid = [{ id: 'paid', label: 'Já paguei' }];
      if (methodId === 'card' || methodId === 'debit') {
        const lastInstallment = V.buildInstallments(charge.amount).at(-1);
        const terms = methodId === 'card' ? `no cartão de crédito, em até *${lastInstallment.label}*` : 'no cartão de débito';
        const intro = `Aqui está o link seguro para pagar *${V.formatBRL(charge.amount)}* ${terms}. A unidade fica segurada por *2 horas*.`;
        return makeTurn([text(intro), { kind: 'pix', label: 'Pagamento com cartão', code: 'https://pagar.sitiodaveinha.demo/R-1054', copyLabel: 'Copiar link' }], paid, NOTES.card);
      }
      if (methodId === 'boleto') {
        const intro = `Boleto de *${V.formatBRL(charge.amount)}*, com vencimento em *${V.formatWeekdayDate(V.boletoDueDate())}*. Segurei a unidade até lá.`;
        return makeTurn([text(intro), { kind: 'pix', label: `Boleto · ${V.formatBRL(charge.amount)}`, code: V.buildBoletoLine(charge.amount) }], paid, NOTES.boleto);
      }
      if (methodId === 'transfer') {
        const intro = `${charge.label}: *${V.formatBRL(charge.amount)}* por transferência. Segurei a unidade por até *24 horas*; mande o comprovante aqui que a equipe confere.`;
        return makeTurn([text(intro), { kind: 'pix', label: 'Chave Pix (CNPJ) para TED', code: '00.000.000/0001-00', copyLabel: 'Copiar chave' }], [{ id: 'paid', label: 'Enviei o comprovante' }], NOTES.transfer);
      }
      const intro = `Segurei a unidade por *24 horas*. ${charge.label}: *${V.formatBRL(charge.amount)}*. É só pagar o Pix abaixo.`;
      return makeTurn([text(intro), { kind: 'pix', amount: V.formatBRL(charge.amount), code: buildPixCode(charge.amount) }], paid, NOTES.pix);
    }

    function showConfirmation() {
      const unit = V.findUnit(state.unitId);
      const { stay, choice } = state;
      const charge = V.chargeFor({ stay, plan: state.plan });
      const receipt = {
        kind: 'receipt',
        title: 'Reserva R-1054',
        rows: [
          ['Unidade', unit.name],
          ['Período', `${V.formatShortDate(choice.checkIn)} a ${V.formatShortDate(choice.checkOut)}`],
          ['Pago com', V.findPaymentMethod(state.paymentMethod).label],
          ['Pagamento', charge.label],
          ['Valor pago', V.formatBRL(charge.amount)],
          ['Saldo', V.describeBalance(charge, V.toISO(choice.checkIn))]
        ]
      };
      const info = `${V.stayTermsFor(state.unitId).summary} *Cancelamento:* até 7 dias antes, devolvemos o sinal; depois disso, remarcamos sem custo em até 6 meses.`;
      return makeTurn([text(state.paymentMethod === 'transfer' ? '*Transferência conferida pela equipe* ✅' : '*Pagamento confirmado* ✅'), receipt, text(info), text('Estamos te esperando! Posso ajudar em mais alguma coisa?')], [BACK_TO_MENU], NOTES.paid);
    }

    function showRestaurant() {
      const info = 'Nosso restaurante serve comida mineira no *fogão a lenha*: almoço de sexta a domingo, das 11h30 às 15h30, e jantar aos sábados. Atendemos hóspedes e visitantes, com os ingredientes vindos da horta do sítio.';
      return makeTurn([text(info), text('Se quiser reservar mesa para um grupo, posso chamar a equipe.')], [HUMAN_OPTION, BACK_TO_MENU], NOTES.restaurant);
    }

    function askEventKind() {
      const options = EVENT_KINDS.map((kind) => ({ id: `event:kind:${kind.id}`, label: kind.label }));
      return makeTurn([text('Que bom! Nosso espaço comporta até *200 pessoas*, com a hospedagem do sítio inteira. Qual é o tipo de evento?')], options, NOTES.eventType);
    }

    function askEventDate(kindId) {
      state.eventKind = EVENT_KINDS.find((kind) => kind.id === kindId);
      const options = eventDates.map((date, index) => ({ id: `event:date:${index}`, label: `${V.formatWeekdayDate(date)}` }));
      return makeTurn([text(`${state.eventKind.label}, ótima escolha. Para qual sábado você está pensando? Estes estão livres na agenda:`)], options, NOTES.eventDate);
    }

    function askEventSize(dateIndex) {
      state.eventDate = eventDates[dateIndex];
      const options = EVENT_SIZES.map((size) => ({ id: `event:size:${size.id}`, label: size.label }));
      return makeTurn([text('E quantos convidados, mais ou menos?')], options, NOTES.eventGuests);
    }

    function handOffEvent(sizeId) {
      const size = EVENT_SIZES.find((entry) => entry.id === sizeId);
      const summary = `Anotei: *${state.eventKind.label}*, ${V.formatWeekdayDate(state.eventDate)}, ${size.label.toLowerCase()}.`;
      const closing = 'Passei para nossa equipe, já com todas as informações. Retorno em até 1 hora útil.';
      return makeTurn([text(summary), text(closing)], [BACK_TO_MENU], NOTES.handoff);
    }

    function handOffHuman() {
      const message = 'Claro! Chamei uma pessoa da nossa equipe e ela já recebe o contexto da nossa conversa. Retorno em até 1 hora útil.';
      return makeTurn([text(message)], [BACK_TO_MENU], NOTES.handoff);
    }

    function route(optionId) {
      const parts = optionId.split(':');
      const [scope, first, second] = parts;
      if (optionId === 'menu:stay') return askDates();
      if (optionId === 'menu:restaurant') return showRestaurant();
      if (optionId === 'menu:events') return askEventKind();
      if (optionId === 'menu:human') return handOffHuman();
      if (optionId === 'menu:back') return showMenu();
      if (scope === 'dates') return askGuests(Number(first));
      if (scope === 'guests') return showUnits(Number(first), Number(second));
      if (optionId === 'others') return showOthers();
      if (scope === 'unit') return showReservation(first);
      if (scope === 'plan') return askMethod(first);
      if (scope === 'pay') return showPayment(first);
      if (optionId === 'paid') return showConfirmation();
      if (scope === 'event' && first === 'kind') return askEventDate(second);
      if (scope === 'event' && first === 'date') return askEventSize(Number(second));
      if (scope === 'event' && first === 'size') return handOffEvent(second);
      return showMenu();
    }

    function answer(optionId) {
      const chosen = lastOptions.find((option) => option.id === optionId);
      const turn = route(optionId);
      return { ...turn, userLabel: chosen ? chosen.label : '' };
    }

    reset();
    return { begin, answer };
  }

  function unitThumbnail(unitId) {
    if (!V.unitPhoto || !unitId) return '';
    return `<img class="rich-unit-photo" src="${V.unitPhoto(unitId)}" alt="${escapeHtml(V.unitPhotoAlt(unitId))}" loading="lazy" decoding="async" width="56" height="56">`;
  }

  function createMessageNode(message) {
    const root = document.createElement('div');
    root.className = `rich rich-${message.kind}`;

    if (message.kind === 'text') {
      root.innerHTML = `<p>${richText(message.text)}</p>`;
      return root;
    }

    if (message.kind === 'units') {
      const list = document.createElement('ul');
      message.rows.forEach((row) => {
        const item = document.createElement('li');
        item.innerHTML = `${unitThumbnail(row.unitId)}<span class="rich-unit-name">${escapeHtml(row.name)}</span><span class="rich-unit-detail">${escapeHtml(row.detail)}</span><strong class="rich-unit-price">${escapeHtml(row.price)}</strong>`;
        list.append(item);
      });
      root.append(list);
      return root;
    }

    if (message.kind === 'unit') {
      root.innerHTML = `${unitThumbnail(message.unitId)}<div class="rich-unit-body"><span class="rich-unit-name">${escapeHtml(message.name)}</span><span class="rich-unit-detail">${escapeHtml(message.detail)}</span></div><strong class="rich-unit-price">${escapeHtml(message.price)}</strong>`;
      return root;
    }

    if (message.kind === 'receipt') {
      const title = document.createElement('p');
      title.className = 'rich-title';
      title.textContent = message.title;
      const list = document.createElement('dl');
      message.rows.forEach(([term, value]) => {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `<dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd>`;
        list.append(wrapper);
      });
      root.append(title, list);
      return root;
    }

    const label = document.createElement('p');
    label.className = 'rich-title';
    label.textContent = message.label ?? `Pix copia e cola · ${message.amount}`;
    const code = document.createElement('code');
    code.textContent = message.code;
    const copyButton = document.createElement('button');
    copyButton.type = 'button';
    copyButton.className = 'rich-copy';
    const copyLabel = message.copyLabel ?? 'Copiar código';
    copyButton.textContent = copyLabel;
    copyButton.addEventListener('click', () => {
      const markCopied = () => {
        copyButton.textContent = 'Copiado';
        setTimeout(() => { copyButton.textContent = copyLabel; }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(message.code).then(markCopied, markCopied);
        return;
      }
      markCopied();
    });
    root.append(label, code, copyButton);
    return root;
  }

  function wait(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  V.createFlow = createFlow;
  V.buildPixCode = buildPixCode;
  V.describePeople = describePeople;
  V.createMessageNode = createMessageNode;
  V.richText = richText;
  V.escapeHtml = escapeHtml;
  V.wait = wait;
}(window));
