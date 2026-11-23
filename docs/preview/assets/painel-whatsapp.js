// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const esc = (text) => V.escapeHtml(String(text));
  const TABS = [
    { id: 'account', label: 'Conta', icon: 'shield' },
    { id: 'templates', label: 'Templates', icon: 'receipt' },
    { id: 'menu', label: 'Menu do robô', icon: 'message' },
    { id: 'hours', label: 'Horário', icon: 'clock' },
    { id: 'automatic', label: 'Mensagens automáticas', icon: 'bell' },
    { id: 'quick', label: 'Respostas rápidas', icon: 'edit' },
    { id: 'handoff', label: 'Chamar pessoa', icon: 'users' },
    { id: 'channels', label: 'Canais de venda', icon: 'home' }
  ];
  const TEMPLATE_STATUS = { approved: ['Aprovado', 'check-circle'], review: ['Em análise', 'clock'], rejected: ['Rejeitado', 'x-circle'] };
  const TEMPLATES = [
    { name: 'pre_reserva_sinal', category: 'Utilidade', language: 'pt_BR', status: 'approved', preview: 'Oi, {{1}}! Sua pré-reserva do {{2}} está segurada até {{3}}. Pague o sinal por Pix, cartão, boleto ou transferência: {{4}}' },
    { name: 'lembrete_saldo', category: 'Utilidade', language: 'pt_BR', status: 'approved', preview: 'Faltam {{1}} dias para sua estadia. O saldo de {{2}} vence em {{3}}.' },
    { name: 'devolucao_caucao', category: 'Utilidade', language: 'pt_BR', status: 'review', preview: 'A caução de {{1}} foi devolvida por Pix ou transferência. Obrigado por ficar com a gente!' },
    { name: 'promo_feriado', category: 'Marketing', language: 'pt_BR', status: 'rejected', preview: 'Feriado chegando! Chalés com café colonial a partir de {{1}}.' }
  ];
  const AUTOMATIC = [
    ['Boas-vindas', 'Primeira mensagem do contato', true],
    ['Pré-reserva', 'Logo depois de segurar a data', true],
    ['Lembrete de saldo', '7 dias úteis antes da chegada', true],
    ['Devolução de caução', 'Depois da vistoria de saída', false]
  ];
  const QUICK_REPLIES = ['/sinal — Pode pagar o sinal por Pix, cartão, boleto ou transferência: …', '/endereco — Estamos em Ibiraci-MG. Mando a localização?', '/checkin — Check-in nos chalés a partir das 14h.'];
  const HANDOFF_WORDS = ['atendente', 'pessoa', 'humano', 'reclamação', 'cancelar'];

  function accountHtml() {
    return `<div class="wa-grid"><section class="card-panel"><h2>${V.icon('shield')}Conta do WhatsApp Business</h2><dl class="wa-facts"><div><dt>Conta (WABA)</dt><dd><span class="wa-badge is-ok">${V.icon('check-circle')}Verificada</span></dd></div><div><dt>Número conectado</dt><dd>+55 35 •••••-4821</dd></div><div><dt>Qualidade do número</dt><dd><span class="wa-badge is-ok">${V.icon('check')}Alta</span></dd></div><div><dt>Nome de exibição</dt><dd>Sítio da Véinha <span class="wa-badge is-pending">${V.icon('clock')}Pendente</span></dd></div></dl></section><section class="card-panel"><h2>${V.icon('clock')}Janela de 24 horas</h2><p>Depois da última mensagem do cliente, o sítio pode responder livremente por 24 horas. Fora dessa janela, só com template aprovado pela Meta.</p></section><section class="card-panel"><h2>${V.icon('lock')}Conexão</h2><dl class="wa-facts"><div><dt>Webhook</dt><dd><code>https://api.reservada.••••/webhooks/meta</code></dd></div><div><dt>Token de acesso</dt><dd><code>EAAG••••••••••••••••3fQ</code></dd></div></dl><button type="button" class="btn btn-ghost btn-small" data-test-connection>${V.icon('refresh')}<span>Testar conexão</span></button><p class="wa-test" data-test-result aria-live="polite"></p></section></div>`;
  }

  function templatesHtml() {
    const rows = TEMPLATES.map((template) => {
      const [label, icon] = TEMPLATE_STATUS[template.status];
      return `<tr><td data-label="Nome"><code>${esc(template.name)}</code></td><td data-label="Categoria">${esc(template.category)}</td><td data-label="Idioma">${esc(template.language)}</td><td data-label="Status"><span class="wa-badge is-${template.status}">${V.icon(icon)}${label}</span></td><td data-label="Prévia" class="wa-template-preview">${esc(template.preview)}</td></tr>`;
    }).join('');
    return `<div class="table-wrap"><table class="table"><thead><tr><th>Nome</th><th>Categoria</th><th>Idioma</th><th>Status</th><th>Prévia</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function hoursHtml() {
    return `<section class="card-panel"><h2>${V.icon('clock')}Horário de atendimento humano</h2><div class="wa-hours"><label>Dias <input value="Seg a dom" aria-label="Dias de atendimento"></label><label>Das <input type="time" value="08:00" aria-label="Início"></label><label>Até <input type="time" value="18:00" aria-label="Fim"></label></div><label class="menu-field"><span>Mensagem fora do horário</span><textarea rows="2" aria-label="Mensagem fora do horário">Nossa equipe atende das 8h às 18h. O robô já pode ver datas e fazer sua pré-reserva por aqui!</textarea></label></section>`;
  }

  function switchListHtml(items) {
    return `<ul class="wa-switches">${items.map(([title, when, isOn], index) => `<li><span><strong>${esc(title)}</strong><small>${esc(when)}</small></span><button type="button" role="switch" class="switch" aria-checked="${isOn}" aria-label="Ativar ${esc(title)}" data-switch="${index}"><span class="switch-knob"></span></button></li>`).join('')}</ul>`;
  }

  function quickHtml() {
    return `<section class="card-panel"><h2>${V.icon('edit')}Respostas rápidas do atendente</h2><ul class="wa-quick">${QUICK_REPLIES.map((reply) => `<li><code>${esc(reply)}</code></li>`).join('')}</ul><p class="muted">No chat do painel, digite / para usar.</p></section>`;
  }

  function handoffHtml() {
    return `<section class="card-panel"><h2>${V.icon('users')}Palavras que chamam uma pessoa</h2><div class="wa-chips">${HANDOFF_WORDS.map((word) => `<span class="wa-chip">${esc(word)}</span>`).join('')}</div><p class="muted">Depois de 2 respostas fora do menu, o robô também chama a equipe.</p></section>`;
  }

  function panelFor(tabId, container) {
    if (tabId === 'menu') return V.renderWhatsappMenuEditor(container);
    const html = { account: accountHtml, templates: templatesHtml, hours: hoursHtml, automatic: () => `<section class="card-panel"><h2>${V.icon('bell')}Mensagens automáticas</h2>${switchListHtml(AUTOMATIC)}</section>`, quick: quickHtml, handoff: handoffHtml, channels: () => V.panelChannels.channelsHtml() }[tabId];
    container.innerHTML = html();
    return undefined;
  }

  function renderPanelWhatsapp(view) {
    let active = 'account';

    function paint() {
      view.innerHTML = `<p class="example-note">${V.icon('sparkles')}Dados de exemplo. Token e webhook aparecem sempre mascarados.</p><div class="module-tabs" role="group" aria-label="Configurações do WhatsApp">${TABS.map((tab) => `<button type="button" class="module-tab" data-wa-tab="${tab.id}" aria-pressed="${tab.id === active}">${V.icon(tab.icon)}${tab.label}</button>`).join('')}</div><div data-wa-panel></div>`;
      panelFor(active, view.querySelector('[data-wa-panel]'));
    }

    view.addEventListener('click', (event) => {
      if (V.panelChannels.handleChannelClick(event) instanceof Promise && event.target.closest('[data-copy-channel], [data-channel-more]')) return;
      const tab = event.target.closest('[data-wa-tab]');
      const toggle = event.target.closest('[data-switch]');
      if (tab) {
        active = tab.dataset.waTab;
        paint();
      } else if (toggle) toggle.setAttribute('aria-checked', String(toggle.getAttribute('aria-checked') !== 'true'));
      else if (event.target.closest('[data-test-connection]')) {
        const result = view.querySelector('[data-test-result]');
        result.textContent = 'Testando…';
        setTimeout(() => { result.innerHTML = `${V.icon('check-circle')} Conexão ok: token com escopo de envio e app assinado na conta (simulação).`; }, 600);
      }
    });
    paint();
  }

  V.renderPanelWhatsapp = renderPanelWhatsapp;
}(window));
