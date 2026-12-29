// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { IconName } from './Icon';

export type NavEntry = { readonly to: string; readonly label: string; readonly icon: IconName; readonly permission: string; readonly keywords?: string };
export type NavGroupConfig = { readonly id: string; readonly label: string; readonly entries: readonly NavEntry[] };

export const NAV_GROUPS: readonly NavGroupConfig[] = [
  { id: 'operation', label: 'Operação', entries: [
    { to: '/reservas', label: 'Reservas', icon: 'list', permission: 'reservations:manage', keywords: 'reserva orçamento mesa hospedagem' },
    { to: '/pagamentos', label: 'Pagamentos', icon: 'download', permission: 'reservations:manage', keywords: 'cobrança pix cartão boleto caução estorno stripe avisos recebido conversão' },
    { to: '/contas-a-pagar', label: 'Contas a pagar', icon: 'out', permission: 'company:manage', keywords: 'despesas boleto fornecedor vencimento aluguel energia financeiro' },
    { to: '/resultado', label: 'Resultado', icon: 'activity', permission: 'company:manage', keywords: 'lucro receita despesas margem financeiro relatório' },
    { to: '/agenda', label: 'Agenda', icon: 'calendar', permission: 'reservations:manage', keywords: 'unidades dias grade ocupação reserva bloqueio feriado portal' },
    { to: '/estoque', label: 'Estoque e chalés', icon: 'box', permission: 'reservations:manage', keywords: 'itens consumo inventário conferência reposição chalés' },
    { to: '/cancelamentos', label: 'Cancelamentos', icon: 'out', permission: 'reservations:manage', keywords: 'cancelar reserva paga devolução estorno pedido hóspede bloqueio' },
    { to: '/visitas', label: 'Visitas', icon: 'calendar', permission: 'reservations:manage', keywords: 'visita espaço eventos disponibilidade casamento' },
    { to: '/calendario', label: 'Calendário e temporadas', icon: 'calendar', permission: 'catalog:manage', keywords: 'temporada verão férias folga feriado bloqueio datas' },
    { to: '/sugestoes', label: 'Sugestões por perfil', icon: 'sparkles', permission: 'settings:manage', keywords: 'ofertas regras aniversário opcional cupom perfil' },
    { to: '/pedidos', label: 'Pedidos', icon: 'bag', permission: 'orders:manage', keywords: 'encomenda antecipado' },
    { to: '/clientes', label: 'Clientes', icon: 'contact', permission: 'customers:read', keywords: 'hóspedes cadastro' },
  ] },
  { id: 'whatsapp', label: 'WhatsApp', entries: [
    { to: '/conversas', label: 'Conversas', icon: 'chat', permission: 'conversations:manage', keywords: 'atendimento mensagens' },
    { to: '/documentos', label: 'Documentos', icon: 'file', permission: 'conversations:manage', keywords: 'arquivos anexos' },
    { to: '/whatsapp/respostas', label: 'Respostas rápidas', icon: 'zap', permission: 'conversations:manage', keywords: 'atalhos modelos' },
    { to: '/robo', label: 'Robô', icon: 'bot', permission: 'bot:manage', keywords: 'fluxos textos faq' },
    { to: '/whatsapp/conexao', label: 'Conexão', icon: 'plug', permission: 'bot:manage', keywords: 'número meta' },
    { to: '/whatsapp/pos-venda', label: 'Pós\u2011venda', icon: 'send', permission: 'bot:manage', keywords: 'pós-venda pos-venda lembrete avaliação despedida cupom evolution' },
  ] },
  { id: 'site', label: 'Site', entries: [
    { to: '/site', label: 'Site', icon: 'globe', permission: 'settings:manage', keywords: 'fotos aviso redes' },
    { to: '/fotos-comuns', label: 'Fotos comuns', icon: 'sparkles', permission: 'settings:manage', keywords: 'fotos paisagens compartilhadas pacotes galeria biblioteca' },
    { to: '/traducoes', label: 'Traduções', icon: 'globe', permission: 'settings:manage', keywords: 'idiomas inglês espanhol chinês english español' },
    { to: '/campanhas', label: 'Campanhas', icon: 'tag', permission: 'customers:read', keywords: 'cupom desconto contatos leads' },
    { to: '/novidades', label: 'Novidades', icon: 'news', permission: 'content:manage', keywords: 'blog posts' },
    { to: '/links', label: 'Página de links', icon: 'link', permission: 'content:manage', keywords: 'instagram bio linktree botões redes' },
    { to: '/cardapio', label: 'Cardápio e pacotes', icon: 'box', permission: 'catalog:manage', keywords: 'catálogo preços pratos' },
  ] },
  { id: 'company', label: 'Empresa', entries: [
    { to: '/empresa', label: 'Empresa', icon: 'contact', permission: 'settings:manage', keywords: 'marca horário certificado' },
    { to: '/integracoes', label: 'Integrações', icon: 'plug', permission: 'company:manage', keywords: 'portais beds24 booking airbnb expedia decolar stripe pagamento conectado sincronização' },
    { to: '/usuarios', label: 'Usuários', icon: 'users', permission: 'staff:manage', keywords: 'equipe permissões' },
    { to: '/notificacoes', label: 'Notificações', icon: 'send', permission: 'bot:manage', keywords: 'e-mails envios reenviar modelos falhou' },
    { to: '/privacidade', label: 'Privacidade', icon: 'file', permission: 'customers:write', keywords: 'lgpd exclusão de dados pedidos' },
    { to: '/atividade', label: 'Atividade', icon: 'activity', permission: 'audit:read', keywords: 'auditoria histórico' },
  ] },
];

const MOBILE_BAR_ORDER = ['/reservas', '/conversas', '/pedidos', '/clientes', '/robo'];
const MOBILE_BAR_SIZE = 4;

export function findNavEntry(pathname: string): NavEntry | undefined {
  return NAV_GROUPS.flatMap((group) => group.entries).find((entry) => pathname === entry.to || pathname.startsWith(`${entry.to}/`));
}

// The first allowed entries of the preferred order; the rest live behind "Mais".
export function pickMobileBarEntries(canOpen: (permission: string) => boolean): NavEntry[] {
  const all = NAV_GROUPS.flatMap((group) => group.entries);
  return MOBILE_BAR_ORDER.flatMap((to) => all.filter((entry) => entry.to === to && canOpen(entry.permission))).slice(0, MOBILE_BAR_SIZE);
}

// Pending counts of the items that only live inside the "Mais" sheet: the bar shows them on "Mais" itself.
export function countHiddenBadges(params: { readonly items: readonly { readonly to: string; readonly badge?: number }[]; readonly barEntries: readonly { readonly to: string }[] }): number {
  return params.items
    .filter((item) => !params.barEntries.some((entry) => entry.to === item.to))
    .reduce((total, item) => total + (item.badge ?? 0), 0);
}

export function describeMoreButton(hiddenPendingCount: number): string {
  if (hiddenPendingCount <= 0) return 'Mais';
  return `Mais, ${hiddenPendingCount} ${hiddenPendingCount === 1 ? 'pendência' : 'pendências'}`;
}
