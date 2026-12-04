// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { PageHeader } from '@/ui/PageHeader';

import { PostSaleMessagesSection } from './postSale/PostSaleMessagesSection';
import { PostSaleSettingsSection } from './postSale/PostSaleSettingsSection';
import '@/styles/payments.css';
import '@/styles/post-sale.css';

// WhatsApp > Pós-venda: when each message goes out, and what went out.
export function PostSalePage(): ReactNode {
  return (
    <>
      <PageHeader title="Pós-venda" subtitle="Mensagens pela linha de pós-venda: lembrete, boas-vindas, despedida, avaliação e cupom para voltar." />
      <div className="post-sale-page">
        <PostSaleSettingsSection />
        <PostSaleMessagesSection />
      </div>
    </>
  );
}
