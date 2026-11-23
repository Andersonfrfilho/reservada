(function (global) {
  'use strict';

  const WEEKEND_SURCHARGE = 0.2;
  const DEPOSIT_RATE = 0.3;
  const MILLISECONDS_PER_DAY = 86400000;
  const PROTECTED_WINDOW_DAYS = 14;
  const FEATURED_UNIT_ID = 'chale3';
  const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  const units = [
    { id: 'casa', name: 'Casa da Roça', kind: 'house', capacity: 8, price: 1200, blurb: 'Suíte temática japonesa, quarto amplo com cama de casal, sala com sofá-cama, cozinha completa com fogão a lenha e varanda para 12 pessoas. Colchões extras sob pedido.' },
    { id: 'chale1', name: 'Chalé 1', kind: 'chalet', capacity: 4, price: 480, blurb: 'Térreo e totalmente acessível, com banheiro adaptado.' },
    { id: 'chale2', name: 'Chalé 2', kind: 'chalet', capacity: 2, price: 420, blurb: 'Refúgio de casal com banheira e vista para o pomar.' },
    { id: 'chale3', name: 'Chalé 3', kind: 'chalet', capacity: 4, price: 480, blurb: 'Ideal para família: dois ambientes e varanda com rede.' },
    { id: 'chale4', name: 'Chalé 4', kind: 'chalet', capacity: 5, price: 480, blurb: 'O maior dos chalés, com mezanino e lareira.' },
    { id: 'chale5', name: 'Chalé 5', kind: 'chalet', capacity: 2, price: 420, blurb: 'Casal, com deck privativo de frente para a mata.' }
  ];
  const eventSpace = { id: 'eventos', name: 'Espaço de eventos' };
  const HOLIDAYS = [
    ['2026-11-02', 'Finados'], ['2026-11-15', 'Proclamação da República'], ['2026-11-20', 'Consciência Negra'],
    ['2026-12-25', 'Natal'], ['2026-12-31', 'Réveillon'], ['2027-01-01', 'Ano-Novo'],
    ['2027-02-08', 'Carnaval'], ['2027-02-09', 'Carnaval'], ['2027-03-26', 'Sexta-feira Santa'],
    ['2027-04-21', 'Tiradentes'], ['2027-05-01', 'Dia do Trabalho'], ['2027-05-27', 'Corpus Christi'],
    ['2027-09-07', 'Independência'], ['2027-10-12', 'Nossa Senhora Aparecida'], ['2027-11-02', 'Finados'],
    ['2027-11-15', 'Proclamação da República'], ['2027-11-20', 'Consciência Negra'], ['2027-12-25', 'Natal']
  ];
  const holidayByISO = new Map(HOLIDAYS);

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function addDays(date, amount) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
  }

  function diffInDays(from, to) {
    return Math.round((startOfDay(to) - startOfDay(from)) / MILLISECONDS_PER_DAY);
  }

  function toISO(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function parseISO(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function formatShortDate(date) {
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function formatWeekdayDate(date) {
    return `${WEEKDAYS_SHORT[date.getDay()]} ${formatShortDate(date)}`;
  }

  function formatBRL(value) {
    const hasCents = Math.round(value * 100) % 100 !== 0;
    return value.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  const today = startOfDay(new Date());

  function findNextWeekday(from, weekday) {
    let cursor = from;
    while (cursor.getDay() !== weekday) cursor = addDays(cursor, 1);
    return cursor;
  }

  const scenarioStart = findNextWeekday(addDays(today, 4), 5);
  const scenarioWindowEndISO = toISO(addDays(scenarioStart, PROTECTED_WINDOW_DAYS));
  const scenarioStartISO = toISO(scenarioStart);

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const month = {
    start: monthStart,
    days: daysInMonth,
    label: `${MONTH_NAMES[monthStart.getMonth()]} de ${monthStart.getFullYear()}`
  };

  const scenarioWeekendEndISO = toISO(addDays(scenarioStart, 3));
  const WEEKEND_FREE_UNIT_IDS = ['casa', 'chale1', 'chale4'];

  function isInsideProtectedWindow(iso) {
    return iso >= scenarioStartISO && iso < scenarioWindowEndISO;
  }

  function isKeptFree(unitId, iso) {
    if (unitId === FEATURED_UNIT_ID) return isInsideProtectedWindow(iso);
    return WEEKEND_FREE_UNIT_IDS.includes(unitId) && iso >= scenarioStartISO && iso < scenarioWeekendEndISO;
  }

  function isSameMonthAsAgenda(date) {
    return date.getFullYear() === monthStart.getFullYear() && date.getMonth() === monthStart.getMonth();
  }

  function findEventDay() {
    for (let day = 15; day <= daysInMonth; day += 1) {
      const candidate = new Date(monthStart.getFullYear(), monthStart.getMonth(), day);
      const isFreeSaturday = candidate.getDay() === 6 && !isInsideProtectedWindow(toISO(candidate));
      if (isFreeSaturday) return day;
    }
    return 21;
  }

  const eventDay = findEventDay();
  const eventISO = toISO(new Date(monthStart.getFullYear(), monthStart.getMonth(), eventDay));

  const bookingSeeds = [
    { id: 'R-1042', unitId: 'casa', guest: 'Marcelo Andrade', startDay: 3, nights: 3, status: 'confirmed', guests: 8, channel: 'WhatsApp' },
    { id: 'R-1043', unitId: 'chale1', guest: 'Patrícia Lemos', startDay: 6, nights: 2, status: 'confirmed', guests: 3, channel: 'Site' },
    { id: 'R-1044', unitId: 'chale2', guest: 'Rogério e Ana Duarte', startDay: 10, nights: 3, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1045', unitId: 'chale3', guest: 'Família Nogueira', startDay: 1, nights: 2, status: 'confirmed', guests: 4, channel: 'Site' },
    { id: 'R-1048', unitId: 'chale4', guest: 'Helena Prado', startDay: 9, nights: 2, status: 'pending', guests: 2, channel: 'WhatsApp', holdMinutes: 84 },
    { id: 'R-1046', unitId: 'chale4', guest: 'Cláudio Ferraz', startDay: 4, nights: 4, status: 'confirmed', guests: 5, channel: 'WhatsApp' },
    { id: 'R-1050', unitId: 'chale4', guest: 'Beatriz Moura', startDay: 22, nights: 2, status: 'confirmed', guests: 4, channel: 'Site' },
    { id: 'R-1047', unitId: 'chale5', guest: 'Thiago e Luana Reis', startDay: 12, nights: 2, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1052', unitId: 'chale5', guest: 'Sandra Vilela', startDay: 24, nights: 3, status: 'pending', guests: 2, channel: 'Site', holdMinutes: 37 },
    { id: 'R-1049', unitId: 'casa', guest: 'Família Albuquerque', startDay: 23, nights: 3, status: 'confirmed', guests: 10, channel: 'WhatsApp' },
    { id: 'R-1051', unitId: 'chale1', guest: 'Eduardo Bastos', startDay: 16, nights: 3, status: 'confirmed', guests: 3, channel: 'WhatsApp' },
    { id: 'R-1053', unitId: 'chale2', guest: 'Juliana Cardoso', startDay: 24, nights: 2, status: 'pending', guests: 2, channel: 'WhatsApp', holdMinutes: 112 },
    { id: 'R-1055', unitId: 'casa', guest: 'Grupo Pedra Azul', startDay: 9, nights: 3, status: 'confirmed', guests: 9, channel: 'Site' },
    { id: 'R-1056', unitId: 'casa', guest: 'Família Rezende', startDay: 14, nights: 3, status: 'confirmed', guests: 11, channel: 'WhatsApp' },
    { id: 'R-1057', unitId: 'chale1', guest: 'Gustavo Lima', startDay: 1, nights: 3, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1058', unitId: 'chale1', guest: 'Mônica e Paulo Dias', startDay: 10, nights: 4, status: 'confirmed', guests: 3, channel: 'Site' },
    { id: 'R-1059', unitId: 'chale1', guest: 'Isabela Freitas', startDay: 20, nights: 4, status: 'pending', guests: 4, channel: 'WhatsApp', holdMinutes: 63 },
    { id: 'R-1060', unitId: 'chale1', guest: 'Antônio Siqueira', startDay: 26, nights: 4, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1061', unitId: 'chale2', guest: 'Carolina e Renato', startDay: 2, nights: 4, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1062', unitId: 'chale2', guest: 'Vanessa Brito', startDay: 14, nights: 4, status: 'confirmed', guests: 2, channel: 'Site' },
    { id: 'R-1063', unitId: 'chale2', guest: 'Henrique Salles', startDay: 27, nights: 3, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1064', unitId: 'chale3', guest: 'Família Toledo', startDay: 4, nights: 3, status: 'confirmed', guests: 4, channel: 'Site' },
    { id: 'R-1065', unitId: 'chale3', guest: 'Leandro Porto', startDay: 16, nights: 4, status: 'confirmed', guests: 3, channel: 'WhatsApp' },
    { id: 'R-1066', unitId: 'chale3', guest: 'Priscila Matos', startDay: 21, nights: 4, status: 'confirmed', guests: 4, channel: 'WhatsApp' },
    { id: 'R-1067', unitId: 'chale3', guest: 'Wagner Almeida', startDay: 26, nights: 3, status: 'confirmed', guests: 2, channel: 'Site' },
    { id: 'R-1068', unitId: 'chale4', guest: 'Márcia Ribeiro', startDay: 12, nights: 4, status: 'confirmed', guests: 5, channel: 'WhatsApp' },
    { id: 'R-1069', unitId: 'chale4', guest: 'Família Camargo', startDay: 17, nights: 4, status: 'confirmed', guests: 5, channel: 'Site' },
    { id: 'R-1070', unitId: 'chale4', guest: 'Otávio Neves', startDay: 25, nights: 5, status: 'confirmed', guests: 4, channel: 'WhatsApp' },
    { id: 'R-1071', unitId: 'chale5', guest: 'Bruna e Felipe', startDay: 1, nights: 4, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1072', unitId: 'chale5', guest: 'Raquel Monteiro', startDay: 6, nights: 4, status: 'confirmed', guests: 2, channel: 'Site' },
    { id: 'R-1073', unitId: 'chale5', guest: 'Débora e Caio', startDay: 20, nights: 3, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'R-1074', unitId: 'chale5', guest: 'Nelson Prates', startDay: 28, nights: 3, status: 'confirmed', guests: 2, channel: 'WhatsApp' },
    { id: 'B-0007', unitId: 'chale3', guest: 'Manutenção do telhado', startDay: 13, nights: 2, status: 'blocked', guests: 0, channel: 'Equipe' },
    { id: 'B-0008', unitId: 'casa', guest: 'Pintura da varanda', startDay: 27, nights: 2, status: 'blocked', guests: 0, channel: 'Equipe' },
    { id: 'B-0009', unitId: 'chale5', guest: 'Uso da família', startDay: 17, nights: 2, status: 'blocked', guests: 0, channel: 'Equipe' }
  ];

  function dayDate(day) {
    return new Date(monthStart.getFullYear(), monthStart.getMonth(), day);
  }

  function overlapsEventDay(seed) {
    return eventDay >= seed.startDay && eventDay < seed.startDay + seed.nights;
  }

  function overlapsProtectedWindow(seed) {
    for (let offset = 0; offset < seed.nights; offset += 1) {
      if (isKeptFree(seed.unitId, toISO(dayDate(seed.startDay + offset)))) return true;
    }
    return false;
  }

  function findHoliday(date) {
    return holidayByISO.get(toISO(date));
  }

  function isSurchargeNight(date) {
    const weekday = date.getDay();
    if (weekday === 5 || weekday === 6) return true;
    return Boolean(findHoliday(date) || findHoliday(addDays(date, 1)));
  }

  function findUnit(unitId) {
    return units.find((unit) => unit.id === unitId);
  }

  function calculateStay(unitId, checkInISO, checkOutISO) {
    const unit = findUnit(unitId);
    const checkIn = parseISO(checkInISO);
    const nights = diffInDays(checkIn, parseISO(checkOutISO));
    let weekendNights = 0;
    for (let index = 0; index < nights; index += 1) {
      if (isSurchargeNight(addDays(checkIn, index))) weekendNights += 1;
    }
    const base = unit.price * nights;
    const surcharge = Math.round(unit.price * WEEKEND_SURCHARGE * weekendNights);
    const total = base + surcharge;
    return { nights, weekendNights, base, surcharge, total, deposit: Math.round(total * DEPOSIT_RATE * 100) / 100 };
  }

  const CONFIRMED_PAYMENTS = [['pix', 1], ['card', 3], ['pix', 1], ['card', 6], ['boleto', 1], ['debit', 1], ['pix', 1], ['cash', 1], ['card', 1], ['transfer', 1]];

  function pickChannel(seed, index) {
    if (seed.channel === 'Site' && index % 3 === 0) return 'Instagram';
    if (seed.channel === 'WhatsApp' && index % 5 === 0) return 'Telefone';
    return seed.channel;
  }

  function pickPayment(seed, index, stay) {
    if (seed.status === 'blocked') return { paymentMethod: null, installments: 0, amountPaid: 0 };
    if (seed.status === 'pending') return { paymentMethod: index % 2 === 0 ? 'pix' : 'boleto', installments: 1, amountPaid: 0 };
    const [paymentMethod, installments] = CONFIRMED_PAYMENTS[index % CONFIRMED_PAYMENTS.length];
    return { paymentMethod, installments, amountPaid: paymentMethod === 'pix' ? stay.deposit : stay.total };
  }

  const bookings = bookingSeeds
    .filter((seed) => !overlapsEventDay(seed) && !overlapsProtectedWindow(seed))
    .map((seed, index) => {
      const start = dayDate(seed.startDay);
      const endExclusive = addDays(start, seed.nights);
      const isBlocked = seed.status === 'blocked';
      const stay = isBlocked ? { total: 0, deposit: 0 } : calculateStay(seed.unitId, toISO(start), toISO(endExclusive));
      const isPaid = seed.status === 'confirmed';
      const payment = pickPayment(seed, index, stay);
      return {
        ...seed,
        start,
        endExclusive,
        startISO: toISO(start),
        endISO: toISO(endExclusive),
        total: stay.total,
        deposit: stay.deposit,
        depositPaid: isPaid ? stay.deposit : 0,
        ...payment,
        channel: ['debit', 'cash'].includes(payment.paymentMethod) ? 'Balcão' : pickChannel(seed, index),
        inAgenda: true
      };
    });

  const eventBooking = {
    id: 'E-0210',
    unitId: eventSpace.id,
    guest: 'Casamento Marina e Pedro',
    startDay: eventDay,
    nights: 1,
    status: 'event',
    guests: 160,
    channel: 'Equipe',
    start: dayDate(eventDay),
    endExclusive: dayDate(eventDay + 1),
    startISO: eventISO,
    endISO: toISO(dayDate(eventDay + 1)),
    total: 18500,
    deposit: 5550,
    depositPaid: 5550,
    paymentMethod: 'transfer',
    installments: 1,
    amountPaid: 5550,
    inAgenda: true
  };

  const expiredSeeds = [
    { id: 'R-1039', unitId: 'chale2', guest: 'Fábio Teixeira', startDay: 18, nights: 2, guests: 2, channel: 'WhatsApp' },
    { id: 'R-1041', unitId: 'chale4', guest: 'Larissa Gomes', startDay: 11, nights: 3, guests: 4, channel: 'Site' }
  ];

  const expiredBookings = expiredSeeds.map((seed) => {
    const start = dayDate(seed.startDay);
    const endExclusive = addDays(start, seed.nights);
    const stay = calculateStay(seed.unitId, toISO(start), toISO(endExclusive));
    return {
      ...seed,
      status: 'expired',
      start,
      endExclusive,
      startISO: toISO(start),
      endISO: toISO(endExclusive),
      total: stay.total,
      deposit: stay.deposit,
      depositPaid: 0,
      inAgenda: false
    };
  });

  const allBookings = [...bookings, eventBooking, ...expiredBookings];

  function isNightBusy(unitId, date) {
    const iso = toISO(date);
    if (isSameMonthAsAgenda(date)) {
      if (iso === eventISO) return true;
      return bookings.some((booking) => booking.unitId === unitId && iso >= booking.startISO && iso < booking.endISO);
    }
    if (isKeptFree(unitId, iso)) return false;
    const unitIndex = units.findIndex((unit) => unit.id === unitId);
    const dayOfYear = diffInDays(new Date(date.getFullYear(), 0, 0), date);
    return (unitIndex * 7 + dayOfYear * 13 + date.getMonth() * 5) % 10 < 2;
  }

  function listAvailableUnits(params) {
    const { checkInISO, checkOutISO, guests } = params;
    const checkIn = parseISO(checkInISO);
    const nights = diffInDays(checkIn, parseISO(checkOutISO));
    if (nights < 1) return [];
    return units
      .filter((unit) => unit.capacity >= guests)
      .filter((unit) => {
        for (let index = 0; index < nights; index += 1) {
          if (isNightBusy(unit.id, addDays(checkIn, index))) return false;
        }
        return true;
      })
      .map((unit) => ({ unit, stay: calculateStay(unit.id, checkInISO, checkOutISO) }))
      .sort((first, second) => first.stay.total - second.stay.total);
  }

  const conversations = [
    {
      id: 'c1', name: 'Helena Prado', handler: 'bot', isQualified: true, lastTime: '14:32', trip: { unitId: 'chale4', startDay: 9, nights: 2, guests: 2 },
      messages: [
        { from: 'client', text: 'Boa tarde! Vocês têm chalé livre para o dia 9?', time: '14:21' },
        { from: 'bot', text: 'Boa tarde, Helena! Consultei a agenda: o Chalé 4 está livre por 2 noites. Quer que eu segure?', time: '14:21' },
        { from: 'client', text: 'Quero sim, somos em 2.', time: '14:24' },
        { from: 'bot', text: 'Segurei o Chalé 4 por 24 horas. O sinal de 30% pode ser por Pix, cartão, boleto ou transferência. Como prefere?', time: '14:24' },
        { from: 'client', text: 'Pix. Vou pagar agora, só um minuto.', time: '14:32' }
      ]
    },
    {
      id: 'c2', name: 'Juliana Cardoso', handler: 'bot', isQualified: true, lastTime: '13:58', trip: { unitId: 'chale2', startDay: 24, nights: 2, guests: 2 },
      messages: [
        { from: 'client', text: 'Oi! Chalé de casal para o fim do mês?', time: '13:49' },
        { from: 'bot', text: 'Oi, Juliana! O Chalé 2 está livre por 2 noites e tem banheira. Posso reservar?', time: '13:49' },
        { from: 'client', text: 'Pode!', time: '13:56' },
        { from: 'bot', text: 'Reserva segurada por 2 horas. Assim que o Pix cair, eu confirmo por aqui.', time: '13:56' }
      ]
    },
    {
      id: 'c3', name: 'Marina Souza', handler: 'human', isQualified: true, lastTime: '12:40', event: { kind: 'Casamento', guests: 160 },
      messages: [
        { from: 'client', text: 'Olá, queremos casar no sítio. Vocês fazem cerimônia e festa no mesmo lugar?', time: '12:12' },
        { from: 'bot', text: 'Olá, Marina! Parabéns! Fazemos sim, até 200 pessoas. Qual a data e quantos convidados?', time: '12:12' },
        { from: 'client', text: 'Sábado do dia do evento, uns 160 convidados.', time: '12:15' },
        { from: 'bot', text: 'Anotei tudo e passei para nossa equipe, já com todas as informações. Retorno em até 1 hora útil.', time: '12:15' },
        { from: 'client', text: 'Podemos visitar o espaço no domingo?', time: '12:40' }
      ]
    },
    {
      id: 'c4', name: 'Sandra Vilela', handler: 'bot', isQualified: true, lastTime: '11:05', trip: { unitId: 'chale5', startDay: 24, nights: 3, guests: 2 },
      messages: [
        { from: 'client', text: 'Bom dia, tem chalé de casal no fim do mês?', time: '10:58' },
        { from: 'bot', text: 'Bom dia, Sandra! O Chalé 5 está livre por 3 noites. Posso segurar para você?', time: '10:58' },
        { from: 'client', text: 'Pode segurar, vou falar com meu marido.', time: '11:05' }
      ]
    },
    {
      id: 'c5', name: 'Roberto Campos', handler: 'bot', isQualified: false, lastTime: '10:12',
      messages: [
        { from: 'client', text: 'Vocês abrem o restaurante no domingo?', time: '10:11' },
        { from: 'bot', text: 'Abrimos sim, Roberto! Almoço de fogão a lenha das 11h30 às 15h30. Quer reservar mesa?', time: '10:11' },
        { from: 'client', text: 'Só queria saber mesmo, obrigado!', time: '10:12' }
      ]
    },
    {
      id: 'c6', name: 'Camila Fonseca', handler: 'human', isQualified: false, lastTime: '09:47',
      messages: [
        { from: 'client', text: 'Posso levar meu cachorro de pequeno porte?', time: '09:45' },
        { from: 'bot', text: 'Essa eu prefiro passar para uma pessoa da equipe, tudo bem? Já chamei alguém.', time: '09:45' },
        { from: 'client', text: 'Tudo bem, aguardo.', time: '09:47' }
      ]
    }
  ];

  global.Veinha = {
    WEEKDAYS_SHORT,
    FEATURED_UNIT_ID,
    DEPOSIT_RATE,
    units,
    eventSpace,
    today,
    month,
    eventDay,
    scenario: { start: scenarioStart },
    bookings: allBookings,
    conversations,
    statusLabels: { confirmed: 'Confirmada', pending: 'Aguardando Pix', blocked: 'Bloqueio', event: 'Evento', expired: 'Expirada' },
    HOLIDAYS,
    findHoliday,
    isSurchargeNight,
    findUnit,
    calculateStay,
    listAvailableUnits,
    isNightBusy,
    addDays,
    diffInDays,
    toISO,
    parseISO,
    formatShortDate,
    formatWeekdayDate,
    formatBRL,
    dayDate
  };
}(window));
