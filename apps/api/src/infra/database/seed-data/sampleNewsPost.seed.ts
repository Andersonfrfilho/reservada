// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CreatePostInput } from '@adatechnology/content-contracts';

export const SAMPLE_NEWS_POST: CreatePostInput = {
  slug: 'bem-vindo-as-novidades',
  title: 'Bem-vindo às novidades do Sítio da Véinha',
  excerpt: 'Aqui o sítio conta o que há de novo: temporadas, eventos e o que sai do fogão a lenha.',
  body: [
    'Este é um **post de exemplo**, ainda em rascunho. Edite ou apague pelo painel, em **Novidades**.',
    '',
    '## O que dá para contar por aqui',
    '',
    '- datas de eventos e temporadas;',
    '- pratos novos no restaurante;',
    '- avisos de funcionamento.',
  ].join('\n'),
  tags: ['novidades'],
  authorName: 'Sítio da Véinha',
};
