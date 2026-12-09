// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Button and list-row labels the flow graphs carry. WhatsApp limits: button ≤ 20 characters, list row ≤ 24.
import { currentBotLocale } from './botLocale';

export type BotLabelTranslations = { readonly 'pt-BR': string; readonly en: string; readonly es: string; readonly 'zh-CN': string };

const label = (portuguese: string, english: string, spanish: string, chinese: string): BotLabelTranslations => (
  { 'pt-BR': portuguese, en: english, es: spanish, 'zh-CN': chinese }
);

export const BOT_LABELS = {
  label_menu: label('📋 Ver menu', '📋 View menu', '📋 Ver menú', '📋 查看菜单'),
  label_call_team: label('🙋 Chamar a equipe', '🙋 Call the team', '🙋 Llamar al equipo', '🙋 联系团队'),
  label_see_other_options: label('🔁 Ver outras opções', '🔁 See other options', '🔁 Ver otras opciones', '🔁 查看其他选项'),
  label_other_questions: label('❓ Outras dúvidas', '❓ Other questions', '❓ Otras dudas', '❓ 其他问题'),
  label_no_thanks: label('👋 Não, obrigado', '👋 No, thanks', '👋 No, gracias', '👋 不用了，谢谢'),
  label_confirm: label('✅ Confirmar', '✅ Confirm', '✅ Confirmar', '✅ 确认'),
  label_fix: label('✏️ Corrigir', '✏️ Fix', '✏️ Corregir', '✏️ 修改'),
  label_back_to_summary: label('↩️ Voltar ao resumo', '↩️ Back to summary', '↩️ Volver al resumen', '↩️ 返回摘要'),
  label_cancel: label('❌ Cancelar', '❌ Cancel', '❌ Cancelar', '❌ 取消'),
  label_restart: label('✏️ Recomeçar', '✏️ Start over', '✏️ Reiniciar', '✏️ 重新开始'),
  label_no_notes: label('⏭️ Sem observação', '⏭️ No notes', '⏭️ Sin notas', '⏭️ 无备注'),
  label_skip: label('⏭️ Pular', '⏭️ Skip', '⏭️ Omitir', '⏭️ 跳过'),
  label_email: label('✉️ E-mail', '✉️ E-mail', '✉️ Correo', '✉️ 邮箱'),
  label_my_reservation: label('🧳 Minha reserva', '🧳 My reservation', '🧳 Mi reserva', '🧳 我的预订'),
  label_language: label('🌐 Language / Idioma', '🌐 Language / Idioma', '🌐 Language / Idioma', '🌐 语言 / Language'),
  label_view_site: label('Ver no site', 'View on the site', 'Ver en la web', '在网站查看'),
  label_view_food_menu: label('Ver cardápio', 'See the food menu', 'Ver la carta', '查看菜单'),
  label_view_photos: label('Ver fotos e detalhes', 'Photos and details', 'Fotos y detalles', '查看照片和详情'),
  label_track_reservation: label('Acompanhar reserva', 'Track reservation', 'Seguir la reserva', '跟进预订'),
  label_directions: label('Como chegar', 'Directions', 'Cómo llegar', '查看路线'),
  label_my_area: label('Minha área', 'My area', 'Mi área', '我的账户'),
  label_pay_pix: label('💠 Pix', '💠 Pix', '💠 Pix', '💠 Pix'),
  label_pay_credit_card: label('💳 Cartão de crédito', '💳 Credit card', '💳 Tarjeta crédito', '💳 信用卡'),
  label_pay_boleto: label('🧾 Boleto', '🧾 Boleto', '🧾 Boleto', '🧾 Boleto'),
  label_pay_boleto_link: label('Gerar boleto', 'Get the boleto', 'Generar boleto', '生成 Boleto'),
  label_pay_card: label('Pagar com cartão', 'Pay by card', 'Pagar con tarjeta', '银行卡支付'),
  label_accept_term: label('Ler e aceitar', 'Read and accept', 'Leer y aceptar', '阅读并接受'),
  label_view_packages: label('Ver pacotes', 'View packages', 'Ver paquetes', '查看套餐'),
  label_view_categories: label('Ver categorias', 'View categories', 'Ver categorías', '查看分类'),
  label_view_options: label('Ver opções', 'View options', 'Ver opciones', '查看选项'),
  label_view_addons: label('Ver opcionais', 'View extras', 'Ver opcionales', '查看增值项目'),
  label_view_questions: label('Ver dúvidas', 'View questions', 'Ver dudas', '查看问题'),
  label_view_dishes: label('Ver pratos', 'View dishes', 'Ver platos', '查看菜品'),
  label_view_reservations: label('Ver reservas', 'View reservations', 'Ver reservas', '查看预订'),
  label_choose: label('Escolher', 'Choose', 'Elegir', '选择'),
  label_yes_pet: label('🐾 Sim', '🐾 Yes', '🐾 Sí', '🐾 是'),
  label_yes: label('Sim', 'Yes', 'Sí', '是'),
  label_no: label('Não', 'No', 'No', '否'),
  label_change_people: label('👥 Mudar pessoas', '👥 Change people', '👥 Cambiar personas', '👥 修改人数'),
  label_talk_team: label('🙋 Falar com a equipe', '🙋 Talk to the team', '🙋 Hablar con equipo', '🙋 联系团队'),
  label_lodging: label('🏡 Hospedagem', '🏡 Lodging', '🏡 Alojamiento', '🏡 住宿'),
  label_event: label('🎉 Evento', '🎉 Event', '🎉 Evento', '🎉 活动'),
  label_birthday: label('🎂 Aniversário', '🎂 Birthday', '🎂 Cumpleaños', '🎂 生日'),
  label_proposal: label('💍 Pedido de casamento', '💍 Proposal', '💍 Pedida de mano', '💍 求婚'),
  label_honeymoon: label('🌙 Lua de mel', '🌙 Honeymoon', '🌙 Luna de miel', '🌙 蜜月'),
  label_other: label('✨ Outro', '✨ Other', '✨ Otro', '✨ 其他'),
  label_dates: label('📅 Datas', '📅 Dates', '📅 Fechas', '📅 日期'),
  label_people: label('👥 Pessoas', '👥 People', '👥 Personas', '👥 人数'),
  label_name: label('🙋 Nome', '🙋 Name', '🙋 Nombre', '🙋 姓名'),
  label_package: label('📦 Pacote', '📦 Package', '📦 Paquete', '📦 套餐'),
  label_book_table: label('🍽️ Reservar mesa', '🍽️ Book a table', '🍽️ Reservar mesa', '🍽️ 预订餐桌'),
  label_not_now: label('Agora não', 'Not now', 'Ahora no', '暂时不用'),
  label_want_to_book: label('📝 Quero reservar', '📝 I want to book', '📝 Quiero reservar', '📝 我想预订'),
  label_other_packages: label('📦 Outros pacotes', '📦 Other packages', '📦 Otros paquetes', '📦 其他套餐'),
  label_place_order: label('🍽️ Fazer pedido', '🍽️ Place order', '🍽️ Hacer pedido', '🍽️ 下单'),
  label_other_categories: label('📋 Outras categorias', '📋 Other categories', '📋 Otras categorías', '📋 其他分类'),
  label_time: label('🕐 Horário', '🕐 Time', '🕐 Hora', '🕐 时间'),
  label_day: label('📅 Dia', '📅 Day', '📅 Día', '📅 日子'),
  label_dishes: label('🍽️ Pratos', '🍽️ Dishes', '🍽️ Platos', '🍽️ 菜品'),
  label_day_and_time: label('📅 Dia e hora', '📅 Day and time', '📅 Día y hora', '📅 日期和时间'),
  label_add_dish: label('➕ Adicionar prato', '➕ Add a dish', '➕ Añadir plato', '➕ 加菜'),
  label_finish_order: label('✅ Finalizar pedido', '✅ Finish order', '✅ Finalizar pedido', '✅ 完成下单'),
  label_change_date: label('📅 Trocar data', '📅 Change date', '📅 Cambiar fecha', '📅 更改日期'),
  label_companions: label('👥 Acompanhantes', '👥 Companions', '👥 Acompañantes', '👥 同行人员'),
  label_cancel_reservation: label('❌ Cancelar reserva', '❌ Cancel booking', '❌ Cancelar reserva', '❌ 取消预订'),
  label_order_dishes: label('🍽️ Pedir pratos', '🍽️ Order dishes', '🍽️ Pedir platos', '🍽️ 点菜'),
  label_directions_pin: label('📍 Como chegar', '📍 Directions', '📍 Cómo llegar', '📍 查看路线'),
  label_new_reservation: label('🆕 Nova reserva', '🆕 New reservation', '🆕 Nueva reserva', '🆕 新预订'),
  label_back: label('🔙 Voltar', '🔙 Back', '🔙 Volver', '🔙 返回'),
} as const satisfies Record<string, BotLabelTranslations>;

export type BotLabelKey = keyof typeof BOT_LABELS;
export const BOT_LABEL_KEYS = Object.keys(BOT_LABELS) as BotLabelKey[];

// The Portuguese title a graph node was written with → the label that replaces it; ambiguous titles keep the first key.
export const BOT_LABEL_KEY_BY_TITLE: ReadonlyMap<string, BotLabelKey> = new Map(
  [...BOT_LABEL_KEYS].reverse().map((key) => [BOT_LABELS[key]['pt-BR'], key] as const),
);

// Rows the robot builds while it runs (not graph nodes, so not texts the panel edits): fixed in each language.
const ROW_LABELS = {
  dontKnowYet: label('🤷 Ainda não sei', '🤷 Not sure yet', '🤷 Aún no lo sé', '🤷 还不确定'),
  noAddon: label('🚫 Não, obrigado', '🚫 No, thanks', '🚫 No, gracias', '🚫 不用了'),
  noChildren: label('Nenhuma', 'None', 'Ninguno', '没有'),
} as const satisfies Record<string, BotLabelTranslations>;

export function botRowLabel(key: keyof typeof ROW_LABELS): string {
  return ROW_LABELS[key][currentBotLocale()];
}
