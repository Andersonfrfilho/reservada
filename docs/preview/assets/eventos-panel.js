// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Panel screens of the events proposal: publish once to many channels, AI visualizer and events pipeline.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const photo = (name) => `../assets/photos/${name}.webp`;
  const POST_TEXT = 'Fim de tarde no lago: o cenário da cerimônia de sábado. Datas de 2027 abertas para visita.';
  const CHANNELS = [
    ['Site', 'home', true, ''], ['Instagram', 'camera', true, ''], ['Facebook', 'users', true, ''], ['Google', 'search', true, ''],
    ['Pinterest', 'star', true, ''], ['YouTube', 'download', false, 'opcional'], ['TikTok', 'music', false, 'depende de aprovação'], ['LinkedIn', 'briefcase', false, 'depende de aprovação']
  ];
  const STAGES = [
    ['Lead', [['Casamento', '15/05/2027', 120, 'R$ 21.000', 'Site'], ['Corporativo', '12/03/2027', 60, 'R$ 5.000', 'Google']]],
    ['Visita agendada', [['Casamento', '04/09/2027', 180, 'R$ 28.000', 'Instagram'], ['Retiro', '20/02/2027', 40, 'R$ 5.000', 'WhatsApp']]],
    ['Proposta enviada', [['Jogos e esportes', '27/03/2027', 80, 'R$ 5.000', 'Indicação']]],
    ['Contrato', [['Casamento', '18/06/2027', 100, 'R$ 21.000', 'Casamentos.com.br']]],
    ['Sinal pago', [['Festa', '05/12/2026', 70, 'R$ 5.000', 'Site']]]
  ];
  const IA_SHOTS = [['pergolado-jardim', 'Cerimônia no jardim'], ['eventos-tenda', 'Salão sob a tenda'], ['lago-deck', 'Mesa de honra no deck'], ['eventos', 'Mesa dos convidados']];
  const PALETTES = [['terracota', 'Terracota'], ['verde', 'Verde-oliva'], ['azul', 'Azul serenity'], ['dourado', 'Dourado']];

  const panelShell = (title, content) => `<div class="ev-panel"><aside class="ev-panel-nav"><strong>Reservada</strong>${['Visão geral', 'Conteúdo', 'Eventos', 'Visualização com IA', 'Conversas', 'Configurações'].map((item) => `<span${item === title ? ' aria-current="page"' : ''}>${item}</span>`).join('')}</aside><section class="ev-panel-main"><p class="example-note">${V.icon('sparkles')}Dados de exemplo.</p>${content}<footer class="ev-panel-footer"><div data-ada-attribution data-variant="platform"></div></footer></section></div>`;

  function publishHtml() {
    const channels = CHANNELS.map(([name, icon, isOn, note]) => `<button type="button" class="ev-chip" data-toggle aria-pressed="${isOn}"${note.includes('aprovação') ? ' disabled' : ''}>${V.icon(icon)}${name}${note ? `<small>${note}</small>` : ''}</button>`).join('');
    const composer = `<div class="card-panel ev-composer"><h2>${V.icon('edit')}Nova postagem</h2><textarea rows="3" aria-label="Texto da postagem">${POST_TEXT}</textarea><div class="ev-thumbs"><img src="${photo('fim-de-tarde-lago-campo')}" alt="Fim de tarde no lago"><img src="${photo('lago-deck')}" alt="Deck do lago"><span>${V.icon('plus')}</span></div><p class="ev-label">Publicar em</p><div class="ev-chips">${channels}</div><div class="ev-schedule"><label>Data<input type="date" value="2026-11-27"></label><label>Hora<input type="time" value="18:00"></label><button type="button" class="btn btn-primary">${V.icon('calendar')}<span>Agendar nas 5 redes</span></button></div></div>`;
    const previews = `<div class="ev-previews"><article class="ev-prev ev-prev-site"><p class="ev-prev-label">${V.icon('home')}Site · novidades</p><img src="${photo('fim-de-tarde-lago-campo')}" alt=""><h3>Fim de tarde no lago</h3><p>${POST_TEXT}</p></article><article class="ev-prev ev-prev-ig"><p class="ev-prev-label">${V.icon('camera')}Instagram</p><div class="ev-ig-head"><span class="ev-avatar">SV</span><strong>sitiodaveinha</strong></div><img src="${photo('fim-de-tarde-lago-campo')}" alt=""><p><strong>sitiodaveinha</strong> ${POST_TEXT} #casamentonocampo #ibiraci</p></article><article class="ev-prev ev-prev-google"><p class="ev-prev-label">${V.icon('search')}Google · perfil da empresa</p><img src="${photo('fim-de-tarde-lago-campo')}" alt=""><p>${POST_TEXT}</p><span class="btn btn-ghost btn-small">Agendar visita</span></article></div>`;
    const calendar = `<div class="card-panel"><h2>${V.icon('calendar')}Calendário de postagens</h2><ol class="ev-cal">${[['Seg 23', 'Bastidores da montagem'], ['Qua 25', 'Depoimento de casal'], ['Sex 27', 'Fim de tarde no lago'], ['Dom 29', 'Retiro de empresa']].map(([day, text]) => `<li><b>${day}</b><span>${text}</span></li>`).join('')}</ol></div>`;
    return panelShell('Conteúdo', `<h1 class="ev-title">Publique uma vez, saia em todo lugar</h1><div class="ev-publish">${composer}${previews}</div>${calendar}`);
  }

  function visualizerHtml() {
    const chips = (items, selected) => items.map((item) => `<button type="button" class="ev-chip" data-toggle aria-pressed="${item === selected}">${item}</button>`).join('');
    const palettes = PALETTES.map(([id, label], index) => `<button type="button" class="ev-swatch is-${id}" data-palette="${id}" aria-pressed="${index === 0}">${label}</button>`).join('');
    const results = IA_SHOTS.map(([name, caption]) => `<figure><img src="${photo(name)}" alt="${caption}"><span class="ev-stamp">${V.icon('sparkles')}Ilustração</span><figcaption>${caption}</figcaption></figure>`).join('');
    const form = `<div class="card-panel ev-ia-form"><h2>${V.icon('sparkles')}Como seu evento pode ficar</h2><p class="ev-label">Espaço</p><div class="ev-chips">${chips(['Jardim do pergolado', 'Tenda', 'Deck do lago'], 'Jardim do pergolado')}</div><p class="ev-label">Estilo</p><div class="ev-chips">${chips(['Rústico', 'Clássico', 'Boho', 'Corporativo'], 'Rústico')}</div><label class="ev-range">Convidados <b>120</b><input type="range" min="20" max="200" value="120"></label><p class="ev-label">Paleta</p><div class="ev-chips">${palettes}</div><button type="button" class="btn btn-primary">${V.icon('sparkles')}<span>Gerar ilustrações</span></button><p class="muted">2 de 6 gerações usadas neste orçamento.</p></div>`;
    return panelShell('Visualização com IA', `<h1 class="ev-title">Visualização do evento com IA</h1><div class="ev-ia">${form}<div><div class="ia-results" data-palette="terracota">${results}</div><p class="ev-ia-note">${V.icon('shield')}Imagens ilustrativas geradas por IA sobre fotos reais do espaço, sem pessoas. Não são a montagem final. Nesta demonstração, as fotos do sítio fazem o papel das imagens geradas.</p></div></div>`);
  }

  function pipelineHtml() {
    const columns = STAGES.map(([stage, cards]) => `<section class="ev-col"><h2>${stage}<span>${cards.length}</span></h2>${cards.map(([type, date, guests, value, origin]) => `<article class="ev-card"><strong>${type}</strong><p>${V.icon('calendar')}${date} · ${V.icon('users')}${guests}</p><p class="ev-card-value">${value}</p><span class="ev-origin">${origin}</span>${stage === 'Visita agendada' ? `<small>${V.icon('bell')}Lembrete na véspera</small>` : ''}</article>`).join('')}</section>`).join('');
    const totals = `<div class="ev-kpis">${[['Leads no mês', '18'], ['Visitas agendadas', '6'], ['Propostas', '4'], ['Conversão em contrato', '22%']].map(([label, value]) => `<article class="kpi"><span>${label}</span><strong>${value}</strong></article>`).join('')}</div>`;
    return panelShell('Eventos', `<h1 class="ev-title">Funil de eventos</h1>${totals}<div class="ev-board">${columns}</div>`);
  }

  V.eventsPanel = { publishHtml, visualizerHtml, pipelineHtml };
}(window));
