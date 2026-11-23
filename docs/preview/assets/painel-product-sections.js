// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text ?? ''));
  const D = () => V.productDraft;
  const DAY_LETTERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const LABELS = ['Na Sede', 'No sítio', 'Foto ilustrativa', 'Restaurante'];
  const SUMMARY_LIMIT = 140;

  const field = (label, control, hint) => `<label class="ed-field"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span>${control}</label>`;
  const input = (name, value, attributes = '') => `<input data-field="${name}" value="${esc(value)}" ${attributes}>`;
  const check = (name, value, label) => `<label class="ed-check"><input type="checkbox" data-field="${name}"${value ? ' checked' : ''}> ${label}</label>`;
  const daysPicker = (name, days) => `<div class="ed-days" role="group" aria-label="Dias">${DAY_LETTERS.map((letter, day) => `<button type="button" class="ed-day" data-toggle-day="${name}:${day}" aria-pressed="${days.includes(day)}" aria-label="${V.WEEKDAYS_SHORT[day]}">${letter}</button>`).join('')}</div>`;
  const listArea = (name, items, label) => field(label, `<textarea data-list="${name}" rows="4">${esc(items.join('\n'))}</textarea>`, 'um item por linha');

  function general(draft) {
    const categories = V.panelModules.PRODUCT_CATEGORIES.map((category) => `<option value="${category.id}"${category.id === draft.category ? ' selected' : ''}>${category.label}</option>`).join('');
    return `${field('Nome', input('name', draft.name))}${field('Tipo', `<select data-field="category">${categories}</select>`)}${field('Resumo', `<textarea data-field="summary" rows="2">${esc(draft.summary)}</textarea>`, `<span data-summary-count>${draft.summary.length}/${SUMMARY_LIMIT}</span>`)}${field('Descrição longa', `<textarea data-field="description" rows="4">${esc(draft.description)}</textarea>`)}<div class="ed-row">${field('Status', `<select data-field="status"><option value="active"${draft.status === 'active' ? ' selected' : ''}>Ativo</option><option value="paused"${draft.status === 'paused' ? ' selected' : ''}>Pausado</option></select>`)}${field('Ordem de exibição', input('order', draft.order, 'type="number" min="1"'))}</div>${check('featured', draft.featured, 'Destaque na landing')}`;
  }

  function photos(draft) {
    const items = draft.photos.map((photo, index) => {
      const resolved = V.resolvePhoto(photo.key);
      return `<li class="ed-photo" draggable="true" data-photo-index="${index}"><img src="${resolved.src}" alt="${esc(photo.caption)}">${index === 0 ? '<span class="ed-cover">Capa</span>' : ''}<input data-photo-caption="${index}" value="${esc(photo.caption)}" aria-label="Legenda da foto ${index + 1}"><select data-photo-label="${index}" aria-label="Etiqueta da foto ${index + 1}">${LABELS.map((label) => `<option${label === photo.label ? ' selected' : ''}>${label}</option>`).join('')}</select><span class="ed-photo-actions"><button type="button" class="icon-button" data-photo-move="${index}:-1" aria-label="Mover para a esquerda" title="Mover para a esquerda"${index === 0 ? ' disabled' : ''}>${V.icon('chevron-left')}</button><button type="button" class="icon-button" data-photo-cover="${index}" aria-label="Usar como capa" title="Usar como capa">${V.icon('star')}</button><button type="button" class="icon-button" data-photo-move="${index}:1" aria-label="Mover para a direita" title="Mover para a direita"${index === draft.photos.length - 1 ? ' disabled' : ''}>${V.icon('chevron-right')}</button><button type="button" class="icon-button" data-photo-remove="${index}" aria-label="Remover foto" title="Remover foto">${V.icon('x')}</button></span></li>`;
    }).join('');
    return `<div class="ed-dropzone" data-photo-drop tabindex="0">${V.icon('camera')}<span>Arraste fotos aqui ou</span><button type="button" class="btn btn-ghost btn-small" data-photo-add>${V.icon('plus')}<span>Adicionar foto</span></button><small>Simulação: nada é enviado.</small></div><ul class="ed-photos">${items}</ul><p class="muted">Arraste para reordenar. A primeira é a capa.</p>`;
  }

  function capacity(draft) {
    const isEvent = draft.category === 'events';
    const amenities = draft.amenities.map((pill, index) => `<li>${V.icon(pill.icon)}<span>${esc(pill.label)}</span><button type="button" class="ed-chip-remove" data-amenity-remove="${index}" aria-label="Remover ${esc(pill.label)}">${V.icon('x')}</button></li>`).join('');
    const options = D().AMENITY_OPTIONS.map(([icon, label]) => `<option value="${icon}|${label}">${label}</option>`).join('');
    return `<div class="ed-row">${field(isEvent ? 'Convidados' : 'Hóspedes', input('capacity', draft.capacity, 'type="number" min="1"'))}${field('Camas', input('beds', draft.beds, 'type="number" min="0"'))}${field('Banheiros', input('baths', draft.baths, 'type="number" min="0"'))}${field('Vagas de estacionamento', input('parking', draft.parking, 'type="number" min="0"'))}</div>${check('pet', draft.pet, 'Aceita pet')}${check('accessible', draft.accessible, 'Acessível')}<h4>Comodidades (como no site)</h4><ul class="pill-list ed-amenities">${amenities}</ul><div class="ed-row"><select data-amenity-pick aria-label="Comodidade">${options}</select><button type="button" class="btn btn-ghost btn-small" data-amenity-add>${V.icon('plus')}<span>Adicionar</span></button></div>`;
  }

  function pricing(draft, quote) {
    const models = Object.entries(D().PRICE_MODELS).map(([id, label]) => `<option value="${id}"${id === draft.priceModel ? ' selected' : ''}>${label}</option>`).join('');
    const pack = draft.priceModel === 'package' ? `${field('Dias permitidos', daysPicker('packageDays', draft.packageDays))}<div class="ed-row">${field('Entrada', input('checkIn', draft.checkIn, 'type="time"'))}${field('Saída', input('checkOut', draft.checkOut, 'type="time"'))}</div>` : '';
    const seasons = draft.seasons.map((season, index) => `<li class="ed-row"><input data-season="${index}:name" value="${esc(season.name)}" aria-label="Temporada"><input type="date" data-season="${index}:from" value="${season.from}" aria-label="De"><input type="date" data-season="${index}:to" value="${season.to}" aria-label="Até"><input type="number" data-season="${index}:percent" value="${season.percent}" aria-label="Percentual"><button type="button" class="icon-button" data-season-remove="${index}" aria-label="Remover temporada">${V.icon('x')}</button></li>`).join('');
    return `<div class="ed-row">${field('Modelo de cobrança', `<select data-field="priceModel">${models}</select>`)}${field('Preço (R$)', input('price', draft.price, 'type="number" min="0" data-price-input'))}</div>${pack}<div class="ed-row">${field('Sex e sáb (+%)', input('weekendSurcharge', draft.weekendSurcharge, 'type="number" min="0"'))}${field('Mínimo de noites', input('minNights', draft.minNights, 'type="number" min="1"'))}${field('Sinal (%)', input('deposit', draft.deposit, 'type="number" min="0" max="100"'))}${field('Caução', input('caution', draft.caution))}</div>${check('holidaySurcharge', draft.holidaySurcharge, 'Feriado e véspera com o mesmo acréscimo')}<h4>Temporadas</h4><ul class="ed-seasons">${seasons}</ul><button type="button" class="btn btn-ghost btn-small" data-season-add>${V.icon('plus')}<span>Temporada</span></button><section class="ed-quote"><h4>${V.icon('wallet')}Quanto custa?</h4><div class="ed-row">${field('Entrada', `<input type="date" data-quote-date value="${V.toISO(V.addDays(V.today, 4))}">`)}${field('Noites', '<input type="number" data-quote-nights value="2" min="1">')}${field('Pessoas', '<input type="number" data-quote-guests value="2" min="1">')}</div><div data-quote-result>${quote}</div></section>`;
  }

  function availability(draft) {
    const bookings = V.bookings.filter((booking) => booking.unitId === draft.id);
    const days = Array.from({ length: V.month.days }, (_, index) => index + 1).map((day) => {
      const iso = V.toISO(V.dayDate(day));
      const booked = bookings.some((booking) => iso >= booking.startISO && iso < booking.endISO) || (draft.category === 'events' && day === V.eventDay);
      const blocked = draft.blocked.has(iso);
      return `<button type="button" class="ed-cal-day${booked ? ' is-booked' : ''}${blocked ? ' is-blocked' : ''}" data-block-day="${iso}" aria-pressed="${blocked}"${booked ? ' disabled data-tip="Reservado"' : ' data-tip="Clique para bloquear ou liberar"'}>${day}</button>`;
    }).join('');
    const blanks = '<span></span>'.repeat(V.month.start.getDay());
    const units = draft.category === 'events' ? `<h4>Unidades que o pacote ocupa</h4>${V.units.map((unit) => `<label class="ed-check"><input type="checkbox" data-occupy="${unit.id}"${draft.occupiedUnits.includes(unit.id) ? ' checked' : ''}> ${esc(unit.name)}</label>`).join('')}` : '';
    return `<p class="muted">${esc(V.month.label)} · <span class="ed-legend is-booked">reservado</span> <span class="ed-legend is-blocked">bloqueado</span></p><div class="ed-calendar">${DAY_LETTERS.map((letter) => `<span class="ed-cal-head">${letter}</span>`).join('')}${blanks}${days}</div><p class="muted" data-blocked-count>${V.pluralize(draft.blocked.size, 'dia bloqueado', 'dias bloqueados')} (manutenção, uso da família)</p>${units}`;
  }

  function rules(draft) {
    return `${listArea('included', draft.included, 'O que está incluso')}${listArea('rules', draft.rules, 'Regras')}${listArea('schedule', draft.schedule, 'Horários')}${field('Política de cancelamento', `<select data-field="cancellation"><option value="inherit"${draft.cancellation === 'inherit' ? ' selected' : ''}>Herdada do sítio (7 dias: 100%; 3 a 6: 50%)</option><option value="own"${draft.cancellation === 'own' ? ' selected' : ''}>Própria deste produto</option></select>`)}`;
  }

  function vacancies(draft) {
    return `${field('Vagas por dia', input('dailyCapacity', draft.dailyCapacity, 'type="number" min="1"'))}${field('Dias de venda', daysPicker('openDays', draft.openDays))}`;
  }

  V.productSections = { general, photos, capacity, pricing, availability, rules, vacancies, SUMMARY_LIMIT };
}(window));
