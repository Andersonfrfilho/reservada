// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// "Canais de venda" settings tab: iCal, channel manager, Google and Tripadvisor (example data).
(function (global) {
  'use strict';

  const V = global.Veinha;
  const ICAL_EXPORT = 'https://reservada.demo/ical/••••••••/chale3.ics';
  const ICAL_IMPORT = 'https://www.airbnb.com.br/calendar/ical/••••••••.ics';

  function copyFieldHtml(label, value) {
    return `<label class="channel-field"><span>${label}</span><span class="channel-copy"><code>${V.escapeHtml(value)}</code><button type="button" class="icon-button" data-copy-channel="${V.escapeHtml(value)}" aria-label="Copiar ${label}" data-tip="Copiar link">${V.icon('copy')}</button></span></label>`;
  }

  function cardHtml(params) {
    const { brands, title, status, statusKind, body } = params;
    return `<section class="card-panel channel-card"><div class="channel-logos">${brands.map(V.brandLogoHtml).join('')}</div><h2>${title}</h2><p class="channel-status is-${statusKind}">${V.icon(statusKind === 'ok' ? 'check-circle' : statusKind === 'off' ? 'x-circle' : 'clock')}${status}</p>${body}</section>`;
  }

  function channelsHtml() {
    const conflict = `<p class="channel-conflict" role="alert">${V.icon('bell')}<span><strong>Conflito (exemplo):</strong> Chalé 3 vendido no Airbnb em 12/12, mas já tinha uma pré-reserva aqui. O calendário por iCal leva até 2 h para atualizar; com o gerenciador de canais, a agenda única fecha a data na hora.</span></p>`;
    const ical = cardHtml({ brands: ['airbnb', 'booking'], title: 'Calendário por iCal', status: 'Conectado — última sincronização há 12 min', statusKind: 'ok', body: `${copyFieldHtml('Exportar (cole no portal)', ICAL_EXPORT)}${copyFieldHtml('Importar (link do portal)', ICAL_IMPORT)}<p class="muted">Bloqueia as datas nos dois sentidos. Não leva preço.</p>` });
    const manager = cardHtml({ brands: ['stays', 'omnibees', 'cloudbeds'], title: 'Gerenciador de canais', status: 'Opcional — não contratado', statusKind: 'off', body: `<p class="muted">Preço e disponibilidade em tempo real no Airbnb, Booking.com, Expedia e Decolar.</p><div class="channel-logos is-small">${['airbnb', 'booking', 'expedia', 'decolar'].map(V.brandLogoHtml).join('')}</div><button type="button" class="btn btn-ghost btn-small" data-channel-more>${V.icon('arrow-right')}<span>Saber mais</span></button>` });
    const google = cardHtml({ brands: ['google'], title: 'Google', status: 'Perfil a configurar', statusKind: 'pending', body: '<p class="muted">Perfil da empresa com o link de reserva do site, sem comissão.</p>' });
    const tripadvisor = cardHtml({ brands: ['tripadvisor'], title: 'Tripadvisor', status: 'Perfil a configurar', statusKind: 'pending', body: '<p class="muted">Vitrine com fotos e avaliações, levando ao site.</p>' });
    return `${conflict}<div class="channel-grid">${ical}${manager}${google}${tripadvisor}</div><p class="muted">Marcas pertencem aos respectivos donos; indicam canais com que o Reservada se integra, não parceria oficial.</p>`;
  }

  async function handleChannelClick(event) {
    const copy = event.target.closest('[data-copy-channel]');
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copyChannel);
        V.showToast('Link copiado');
      } catch (error) {
        V.showToast('Selecione e copie o link');
      }
      return true;
    }
    if (event.target.closest('[data-channel-more]')) {
      V.showToast('O gerenciador é opcional (etapa 2): veja a proposta, seção “Venda também nos grandes portais”');
      return true;
    }
    return false;
  }

  V.panelChannels = { channelsHtml, handleChannelClick };
}(window));
