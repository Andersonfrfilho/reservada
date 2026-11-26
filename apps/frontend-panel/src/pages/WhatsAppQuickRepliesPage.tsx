// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PageHeader } from '@/ui/PageHeader';

import { QuickRepliesTab } from './bot/QuickRepliesTab';

export function WhatsAppQuickRepliesPage(): ReactNode {
  return (
    <>
      <PageHeader title="Respostas rápidas" subtitle="Textos prontos que a equipe chama com / na conversa. Quem cria e edita: dono e gerente." />
      <QuickRepliesTab />
    </>
  );
}
