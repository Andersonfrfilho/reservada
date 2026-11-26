// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
type BotTextDefinition = {
  readonly label: string;
  readonly description: string;
  readonly defaultBody: string;
  readonly placeholders: readonly string[];
};

export const BOT_TEXT_DEFINITIONS = {
  welcome: {
    label: 'Boas-vindas',
    description: 'Primeira mensagem de quem chama pela primeira vez.',
    defaultBody: 'Oi, {{contactFirstName}}! 🌿 Que alegria receber você aqui no *{{tenantName}}*.\n\nSou a assistente virtual e vou te ajudar rapidinho, a qualquer hora do dia.',
    placeholders: ['{{contactFirstName}}', '{{tenantName}}'],
  },
  welcome_back: {
    label: 'Boas-vindas (retorno)',
    description: 'Quando a pessoa já conversou antes e volta ao menu.',
    defaultBody: 'Que bom te ver de novo, {{contactFirstName}}! 😊',
    placeholders: ['{{contactFirstName}}'],
  },
  menu_prompt: {
    label: 'Pergunta do menu',
    description: 'Texto que acompanha a lista de opções do menu principal.',
    defaultBody: 'Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇',
    placeholders: [],
  },
  menu_button: {
    label: 'Botão do menu',
    description: 'Rótulo do botão que abre a lista (até 20 caracteres).',
    defaultBody: 'Ver opções',
    placeholders: [],
  },
  fallback: {
    label: 'Não entendi',
    description: 'Quando a mensagem não corresponde a nenhuma opção nem pergunta frequente.',
    defaultBody: 'Hmm, acho que não entendi direitinho 🤔\n\nPode escolher uma das opções abaixo? Se preferir, chamo alguém da equipe para você.',
    placeholders: [],
  },
  anything_else: {
    label: 'Posso ajudar em mais algo?',
    description: 'Depois de uma resposta, oferece voltar ao menu ou falar com a equipe.',
    defaultBody: 'Posso te ajudar em mais alguma coisa? 💚',
    placeholders: [],
  },
  human_in_hours: {
    label: 'Atendente (no horário)',
    description: 'Quando a pessoa pede atendente dentro do horário de atendimento.',
    defaultBody: 'Combinado! 🙋 Já chamei alguém da nossa equipe, que vai continuar com você por aqui em instantes.\n\nSe quiser voltar ao menu, é só mandar *menu*.',
    placeholders: [],
  },
  human_out_of_hours: {
    label: 'Atendente (fora do horário)',
    description: 'Quando a pessoa pede atendente fora do horário. {{businessHoursText}} vira o horário cadastrado.',
    defaultBody: 'Nossa equipe atende {{businessHoursText}} 🕗\n\nDeixei seu pedido anotado e alguém te responde assim que voltarmos. Enquanto isso, posso te ajudar pelo *menu*.',
    placeholders: ['{{businessHoursText}}'],
  },
  released_by_staff: {
    label: 'Volta ao robô',
    description: 'Quando o atendente devolve a conversa ao robô.',
    defaultBody: 'Foi um prazer te atender! 🌻 Se precisar de mais alguma coisa, estou por aqui.',
    placeholders: [],
  },
  lodging_intro: {
    label: 'Pacotes de hospedagem',
    description: 'Antes da lista de pacotes de hospedagem.',
    defaultBody: 'Olha só os nossos pacotes de hospedagem 🏡 Toque em um para ver tudo o que está incluso.',
    placeholders: [],
  },
  event_intro: {
    label: 'Pacotes de eventos',
    description: 'Antes da lista de pacotes de eventos.',
    defaultBody: 'Aqui estão os nossos pacotes para eventos 🎉 Toque em um para ver os detalhes.',
    placeholders: [],
  },
  packages_empty: {
    label: 'Sem pacotes',
    description: 'Quando não há pacote cadastrado na categoria.',
    defaultBody: 'Estamos atualizando nossos pacotes neste momento 🛠️ Quer que alguém da equipe te passe os valores?',
    placeholders: [],
  },
  package_quote_only: {
    label: 'Pacote sob consulta',
    description: 'Mostrado no lugar do preço quando o pacote é sob consulta.',
    defaultBody: 'Valor sob consulta',
    placeholders: [],
  },
  restaurant_intro: {
    label: 'Cardápio',
    description: 'Antes da lista de categorias do cardápio.',
    defaultBody: 'Nosso restaurante é de comida feita no fogão a lenha, com muito carinho 🍲 Escolha uma categoria para ver os pratos.',
    placeholders: [],
  },
  restaurant_empty: {
    label: 'Cardápio vazio',
    description: 'Quando não há item disponível no cardápio.',
    defaultBody: 'Nosso cardápio está sendo atualizado agora 🍽️ Quer falar com alguém da equipe?',
    placeholders: [],
  },
  order_intro: {
    label: 'Pedido antecipado',
    description: 'Início do pedido antecipado do restaurante.',
    defaultBody: 'Vamos montar seu pedido antecipado 🍽️ Assim a cozinha prepara tudo com calma para você.',
    placeholders: [],
  },
  order_ask_date: {
    label: 'Pedido: dia',
    description: 'Pergunta o dia do pedido.',
    defaultBody: 'Para qual dia é o pedido? Pode escrever a data (ex.: 12/12), *hoje* ou *amanhã*.',
    placeholders: [],
  },
  order_ask_time: {
    label: 'Pedido: horário',
    description: 'Pergunta o horário.',
    defaultBody: 'E para que horas? (ex.: 12:30)',
    placeholders: [],
  },
  order_ask_people: {
    label: 'Pedido: pessoas',
    description: 'Pergunta quantas pessoas.',
    defaultBody: 'Para quantas pessoas? 👨‍👩‍👧',
    placeholders: [],
  },
  order_pick_item: {
    label: 'Pedido: escolher prato',
    description: 'Lista de pratos disponíveis no dia escolhido.',
    defaultBody: 'Escolha um prato do cardápio 👇',
    placeholders: [],
  },
  order_no_items_day: {
    label: 'Pedido: sem pratos no dia',
    description: 'Quando nenhum prato é servido no dia escolhido.',
    defaultBody: 'Poxa, nesse dia a cozinha não tem pratos disponíveis 😕 Quer escolher outra data?',
    placeholders: [],
  },
  order_ask_quantity: {
    label: 'Pedido: quantidade',
    description: 'Pergunta a quantidade do prato escolhido. {{orderItemName}} vira o nome.',
    defaultBody: 'Quantas porções de *{{orderItemName}}*?',
    placeholders: ['{{orderItemName}}'],
  },
  order_more: {
    label: 'Pedido: mais itens',
    description: 'Depois de adicionar um prato.',
    defaultBody: 'Anotado! ✍️ Quer adicionar mais algum prato?',
    placeholders: [],
  },
  order_ask_notes: {
    label: 'Pedido: observação',
    description: 'Pergunta observações (alergias, preferências).',
    defaultBody: 'Tem alguma observação para a cozinha? Alergia, ponto da carne, sem cebola… Se não tiver, toque em *Sem observação*.',
    placeholders: [],
  },
  order_confirmed: {
    label: 'Pedido registrado',
    description: 'Depois de registrar o pedido. {{orderCode}} vira o código.',
    defaultBody: 'Pedido anotado! 🎉 Seu código é *{{orderCode}}*.\n\nNossa equipe vai confirmar com você por aqui. O pagamento é feito no local, no dia.',
    placeholders: ['{{orderCode}}'],
  },
  reservation_intro: {
    label: 'Pedido de reserva',
    description: 'Início do pedido de reserva.',
    defaultBody: 'Que maravilha! 🥰 Vou anotar seu pedido de reserva e nossa equipe confere a disponibilidade para você.',
    placeholders: [],
  },
  reservation_ask_kind: {
    label: 'Reserva: tipo',
    description: 'Pergunta se é hospedagem ou evento.',
    defaultBody: 'É para hospedagem ou para um evento?',
    placeholders: [],
  },
  reservation_ask_package: {
    label: 'Reserva: pacote',
    description: 'Pergunta qual pacote (opcional).',
    defaultBody: 'Já sabe qual pacote quer? Se ainda não sabe, tudo bem 😉',
    placeholders: [],
  },
  reservation_ask_checkin: {
    label: 'Reserva: entrada',
    description: 'Pergunta a data de entrada (hospedagem).',
    defaultBody: 'Qual a data de entrada? 📅 (ex.: 12/12)',
    placeholders: [],
  },
  reservation_ask_event_date: {
    label: 'Reserva: data do evento',
    description: 'Pergunta a data do evento.',
    defaultBody: 'Qual a data do evento? 📅 (ex.: 20/03)',
    placeholders: [],
  },
  reservation_ask_checkout: {
    label: 'Reserva: saída',
    description: 'Pergunta a data de saída (hospedagem).',
    defaultBody: 'E a data de saída?',
    placeholders: [],
  },
  reservation_ask_guests: {
    label: 'Reserva: pessoas',
    description: 'Pergunta o número de pessoas.',
    defaultBody: 'Quantas pessoas vêm? 👨‍👩‍👧‍👦',
    placeholders: [],
  },
  reservation_ask_name: {
    label: 'Reserva: nome',
    description: 'Pergunta em nome de quem fica o pedido.',
    defaultBody: 'Em nome de quem fica o pedido?',
    placeholders: [],
  },
  reservation_ask_notes: {
    label: 'Reserva: observação',
    description: 'Pergunta observações (pet, ocasião especial…).',
    defaultBody: 'Quer contar mais alguma coisa? Pet, aniversário, alguma necessidade especial… Se não, toque em *Sem observação*.',
    placeholders: [],
  },
  reservation_confirmed: {
    label: 'Pré-reserva registrada',
    description: 'Depois de registrar a pré-reserva. {{reservationCode}} vira o código; {{reservationClaimUrl}}, o link de uso único para ver a reserva na área do hóspede do site.',
    defaultBody: 'Prontinho! 🎉 Seu pedido de reserva *{{reservationCode}}* foi anotado.\n\nNossa equipe confere a disponibilidade e te responde por aqui. A data só fica garantida depois da nossa confirmação.\n\nAcompanhe sua reserva no site 👉 {{reservationClaimUrl}}',
    placeholders: ['{{reservationCode}}', '{{reservationClaimUrl}}'],
  },
  package_search_intro: {
    label: 'Pacotes: antes de perguntar',
    description: 'Antes de perguntar as datas e o número de pessoas, nos pacotes de hospedagem e de eventos.',
    defaultBody: 'Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.',
    placeholders: [],
  },
  package_none_fit: {
    label: 'Pacotes: nenhum comporta',
    description: 'Quando nenhum pacote comporta o número de pessoas informado.',
    defaultBody: 'Não temos um pacote que comporte esse número de pessoas 😕 Quer falar com a equipe para ver o que dá para fazer?',
    placeholders: [],
  },
  menu_site_link: {
    label: 'Ver no site',
    description: 'Resposta da opção "Ver no site" do menu. {{catalogUrl}} vira o link da vitrine.',
    defaultBody: 'Aqui está a nossa vitrine, com fotos, valores e detalhes de tudo 🌿\n{{catalogUrl}}',
    placeholders: ['{{catalogUrl}}'],
  },
  catalog_link: {
    label: 'Link da vitrine',
    description: 'No fim das respostas de hospedagem e de cardápio. {{catalogUrl}} vira o link da vitrine.',
    defaultBody: 'Quer ver fotos e todos os detalhes? Acesse a nossa vitrine 👉 {{catalogUrl}}',
    placeholders: ['{{catalogUrl}}'],
  },
  flow_cancelled: {
    label: 'Pedido cancelado',
    description: 'Quando a pessoa cancela no meio de um pedido.',
    defaultBody: 'Tudo bem, cancelei por aqui 👍 Quando quiser, é só chamar.',
    placeholders: [],
  },
  session_cancelled: {
    label: 'Conversa cancelada',
    description: 'Quando a pessoa escreve sair, cancelar, encerrar ou parar: o que ela estava preenchendo é descartado.',
    defaultBody: 'Tudo bem! Cancelei por aqui. Quando quiser, é só mandar um oi 😊',
    placeholders: [],
  },
  invalid_date: {
    label: 'Data inválida',
    description: 'Quando a data não é entendida.',
    defaultBody: 'Não consegui entender essa data 📅 Pode escrever assim: *12/12* ou *12/12/2026*?',
    placeholders: [],
  },
  past_date: {
    label: 'Data no passado',
    description: 'Quando a data escolhida já passou.',
    defaultBody: 'Essa data não dá certo 😅 Escolha uma data de hoje em diante.',
    placeholders: [],
  },
  checkout_before_checkin: {
    label: 'Saída antes da entrada',
    description: 'Quando a data de saída não é depois da entrada.',
    defaultBody: 'Essa data não dá certo 😅 A saída precisa ser depois da entrada.',
    placeholders: [],
  },
  over_capacity: {
    label: 'Pacote sem essa capacidade',
    description: 'Quando o número de pessoas passa do que o pacote escolhido comporta. {{capacity}} vira o limite.',
    defaultBody: 'Esse pacote comporta até {{capacity}} pessoas 👥 Pode me dizer outro número? Se for mais gente, é só chamar a equipe.',
    placeholders: ['{{capacity}}'],
  },
  invalid_time: {
    label: 'Horário inválido',
    description: 'Quando o horário não é entendido ou está fora do horário do prato.',
    defaultBody: 'Não consegui entender esse horário 🕐 Pode escrever assim: *12:30*?',
    placeholders: [],
  },
  invalid_number: {
    label: 'Número inválido',
    description: 'Quando a quantidade não é um número válido.',
    defaultBody: 'Pode me mandar só o número? Por exemplo: *4*',
    placeholders: [],
  },
  text_too_long: {
    label: 'Texto grande demais',
    description: 'Quando o nome ou a observação digitados passam do limite de caracteres.',
    defaultBody: 'Esse texto ficou grande demais 📝 Pode resumir em poucas palavras?',
    placeholders: [],
  },
  faq_intro: {
    label: 'Dúvidas frequentes',
    description: 'Antes da lista de perguntas frequentes.',
    defaultBody: 'Estas são as dúvidas mais comuns 💡 Toque em uma para ver a resposta.',
    placeholders: [],
  },
  faq_empty: {
    label: 'Sem perguntas frequentes',
    description: 'Quando não há pergunta cadastrada.',
    defaultBody: 'Ainda estou aprendendo as respostas por aqui 📚 Quer falar com alguém da equipe?',
    placeholders: [],
  },
  unsupported_message: {
    label: 'Mensagem sem texto',
    description: 'Quando chega áudio, foto ou figurinha.',
    defaultBody: 'Por enquanto só consigo ler mensagens de texto 🙏 Pode escrever para mim? Se preferir, chamo alguém da equipe.',
    placeholders: [],
  },
} as const satisfies Record<string, BotTextDefinition>;

export type BotTextKey = keyof typeof BOT_TEXT_DEFINITIONS;
export const BOT_TEXT_KEYS = Object.keys(BOT_TEXT_DEFINITIONS) as BotTextKey[];
