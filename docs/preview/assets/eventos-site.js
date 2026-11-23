// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Wedding landing of the events site (option 1 of the events proposal).
(function (global) {
  'use strict';

  const V = global.Veinha;
  const photo = (name) => `../assets/photos/${name}.webp`;
  const TYPES = ['Casamentos', 'Corporativo', 'Retiros', 'Jogos e esportes', 'Festas', 'Hospedagem'];
  const PACKAGES = [
    { name: 'Sede — segunda a quinta', price: 'R$ 5.000', detail: 'Das 13h às 23h, ou diurno das 8h às 18h com charrete', icon: 'sun' },
    { name: 'Sede — fim de semana', price: 'R$ 21.000', detail: 'Até 100 convidados, com os 5 chalés para a família', icon: 'heart', isFeatured: true },
    { name: 'Master', price: 'R$ 28.000', detail: 'Até 200 convidados, chalés e SPA', icon: 'sparkles' }
  ];
  const PORTFOLIO = [['eventos', 'Mesa posta ao ar livre'], ['eventos-tenda', 'Salão sob a tenda'], ['lago-deck', 'Deck do lago'], ['fim-de-tarde-lago-campo', 'Fim de tarde no lago']];
  const FAQ = [
    ['Posso fazer a cerimônia e a festa no sítio?', 'Sim. A cerimônia acontece no jardim do pergolado ou à beira do lago, e a festa na Sede ou sob a tenda.'],
    ['Os convidados podem dormir no sítio?', 'Nos pacotes de fim de semana e Master, os 5 chalés ficam com a família e os padrinhos.'],
    ['Como reservo a data?', 'Depois da visita, a data fica garantida com o sinal e o contrato assinado.']
  ];

  function packagesHtml() {
    return PACKAGES.map((item) => `<article class="ev-package${item.isFeatured ? ' is-featured' : ''}">${V.icon(item.icon)}<h3>${item.name}</h3><p class="ev-price">${item.price}</p><p>${item.detail}</p></article>`).join('');
  }

  function quoteFormHtml() {
    return `<form class="ev-quote" onsubmit="return false"><h3>${V.icon('receipt')}Peça seu orçamento</h3><label>Tipo de evento<select><option>Casamento</option><option>Corporativo</option><option>Retiro</option><option>Jogos e esportes</option><option>Festa</option></select></label><label>Data desejada<input type="date" value="2027-05-15"></label><label>Convidados<input type="number" value="120"></label><label>WhatsApp<input type="tel" placeholder="(35) 9 9999-9999"></label><button type="button" class="btn btn-primary">${V.icon('calendar')}<span>Agendar visita e receber orçamento</span></button><small>Respondemos em até 1 hora útil.</small></form>`;
  }

  function siteHtml() {
    const nav = TYPES.map((type, index) => `<a href="#site"${index === 0 ? ' aria-current="page"' : ''}>${type}</a>`).join('');
    const gallery = PORTFOLIO.map(([name, alt]) => `<figure><img src="${photo(name)}" alt="${alt}" loading="lazy"><figcaption>${alt}</figcaption></figure>`).join('');
    const faq = FAQ.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join('');
    return `<div class="ev-site">
      <header class="ev-site-nav"><strong class="ev-logo">Sítio da Véinha</strong><nav aria-label="Tipos de evento">${nav}</nav><a class="btn btn-primary btn-small" href="#site">${V.icon('whatsapp')}<span>WhatsApp</span></a></header>
      <section class="ev-hero" style="background-image: linear-gradient(90deg, rgba(8,40,40,.72), rgba(8,40,40,.15)), url('../assets/photos/pergolado-jardim.webp')"><div><p class="ev-eyebrow">Casamentos no campo · Ibiraci, MG</p><h1>Diga sim num pedaço especial de Minas</h1><p>Cerimônia no jardim, festa na Sede e a família hospedada nos chalés, num lugar só.</p><div class="ev-cta"><a class="btn btn-primary" href="#site">${V.icon('calendar')}<span>Agendar visita</span></a><a class="btn btn-ghost" href="#site">${V.icon('receipt')}<span>Ver pacotes</span></a></div></div></section>
      <section class="ev-section"><h2>Pacotes para casamento</h2><div class="ev-packages">${packagesHtml()}</div></section>
      <section class="ev-section ev-split"><div><h2>Casamentos que já aconteceram aqui</h2><div class="ev-gallery">${gallery}</div><blockquote class="ev-quote-text">“Depoimento real do casal, com autorização, entra aqui.”</blockquote></div>${quoteFormHtml()}</section>
      <section class="ev-section"><h2>Perguntas frequentes</h2><div class="ev-faq">${faq}</div></section>
      <footer class="ev-site-footer"><div data-ada-attribution data-variant="white-label"></div></footer>
    </div>`;
  }

  V.eventsSite = { siteHtml };
}(window));
