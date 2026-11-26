// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import '@adatechnology/conversations-ui/styles.css';
import { ConversationsProvider, DocumentsWorkspace, type DocumentsWorkspaceLabels } from '@adatechnology/conversations-ui';

import { useAuth } from '@/auth/AuthContext';
import { conversationsApiFor } from '@/conversations/conversationsSdkApi';
import { conversationsRealtime } from '@/conversations/conversationsRealtime';
import { PageHeader } from '@/ui/PageHeader';
import { SdkSelectSkin } from '@/ui/SdkSelectSkin';
import { PeriodFilter } from '@/ui/dateRange/PeriodFilter';
import { normalizeIsoDate } from '@/ui/dateRange/periodHelpers';

import '@/styles/conversations.css';
import '@/styles/documents.css';

const PER_PAGE = 20;
const SOURCES = [{ value: 'customer', label: 'Cliente' }, { value: 'agent', label: 'Equipe' }, { value: 'bot', label: 'Robô' }];
const CATEGORIES = [
  { value: 'image', label: 'Imagens' }, { value: 'document', label: 'PDFs e documentos' }, { value: 'audio', label: 'Áudios' }, { value: 'video', label: 'Vídeos' },
];
const LABELS: Partial<DocumentsWorkspaceLabels> = {
  title: 'Documentos',
  searchPlaceholder: 'Nome do arquivo, contato ou telefone',
  empty: 'Nenhum arquivo ainda. Fotos, PDFs e áudios que os clientes enviam aparecem aqui.',
  sourceFilter: 'Quem enviou',
  categoryFilter: 'Tipo',
  bulkDownloadZip: 'Baixar selecionados',
};

// Every file exchanged in the conversations (images, PDFs, audio), by contact, with type and period filters; view and download by short-lived link.
export function DocumentsPage(): ReactNode {
  const { can } = useAuth();
  const navigate = useNavigate();
  const api = useMemo(() => conversationsApiFor({ canDeleteDocuments: can('bot:manage') }), [can]);
  return (
    <>
      <PageHeader title="Documentos" subtitle="Arquivos que passaram pelas conversas: de qual cliente vieram, de que tipo são e quando chegaram." />
      <ConversationsProvider api={api} sse={conversationsRealtime}>
        <div className="reservada-documents sdk-panel"><SdkSelectSkin>
          <DocumentsWorkspace
            perPage={PER_PAGE} perPageOptions={[10, 20, 50]} syncUrl dateFilter={false} sources={SOURCES} categories={CATEGORIES} labels={LABELS}
            onOpenConversation={(conversationId) => navigate(`/conversas/${conversationId}`)}
            renderFilters={({ extra, setExtra }) => (
              <PeriodFilter id="documents-period" label="Período" period={{ from: normalizeIsoDate(String(extra['from'] ?? '')), to: normalizeIsoDate(String(extra['to'] ?? '')) }}
                onChange={(period) => setExtra({ ...(period.from ? { from: period.from } : {}), ...(period.to ? { to: period.to } : {}) })} />
            )}
          />
        </SdkSelectSkin></div>
      </ConversationsProvider>
    </>
  );
}
