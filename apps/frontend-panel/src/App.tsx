// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { AppLayout } from '@/ui/AppLayout';
import { LoadingState } from '@/ui/StateViews';

import { LoginPage } from '@/pages/LoginPage';
import { ConfirmEmailPage, ForgotPasswordPage, ResetPasswordPage } from '@/pages/PasswordRecoveryPages';

const ConversationsPage = lazy(() => import('@/pages/ConversationsPage').then((module) => ({ default: module.ConversationsPage })));
const ClientsPage = lazy(() => import('@/pages/ClientsPage').then((module) => ({ default: module.ClientsPage })));
const DocumentsPage = lazy(() => import('@/pages/DocumentsPage').then((module) => ({ default: module.DocumentsPage })));
const WhatsAppQuickRepliesPage = lazy(() => import('@/pages/WhatsAppQuickRepliesPage').then((module) => ({ default: module.WhatsAppQuickRepliesPage })));
const WhatsAppConnectionPage = lazy(() => import('@/pages/WhatsAppConnectionPage').then((module) => ({ default: module.WhatsAppConnectionPage })));
const PostSalePage = lazy(() => import('@/pages/PostSalePage').then((module) => ({ default: module.PostSalePage })));
const ReservationsPage = lazy(() => import('@/pages/ReservationsPage').then((module) => ({ default: module.ReservationsPage })));
const AgendaPage = lazy(() => import('@/pages/AgendaPage').then((module) => ({ default: module.AgendaPage })));
const OrdersPage = lazy(() => import('@/pages/OrdersPage').then((module) => ({ default: module.OrdersPage })));
const CatalogPage = lazy(() => import('@/pages/CatalogPage').then((module) => ({ default: module.CatalogPage })));
const SuggestionRulesPage = lazy(() => import('@/pages/SuggestionRulesPage').then((module) => ({ default: module.SuggestionRulesPage })));
const PaymentsPage = lazy(() => import('@/pages/PaymentsPage').then((module) => ({ default: module.PaymentsPage })));
const ExpensesPage = lazy(() => import('@/pages/ExpensesPage').then((module) => ({ default: module.ExpensesPage })));
const StockPage = lazy(() => import('@/pages/StockPage').then((module) => ({ default: module.StockPage })));
const FinanceResultPage = lazy(() => import('@/pages/FinanceResultPage').then((module) => ({ default: module.FinanceResultPage })));
const StayCalendarPage = lazy(() => import('@/pages/StayCalendarPage').then((module) => ({ default: module.StayCalendarPage })));
const AddonsPage = lazy(() => import('@/pages/catalog/AddonsPage').then((module) => ({ default: module.AddonsPage })));
const PackageRulesPage = lazy(() => import('@/pages/catalog/PackageRulesPage').then((module) => ({ default: module.PackageRulesPage })));
const UnitsPage = lazy(() => import('@/pages/catalog/UnitsPage').then((module) => ({ default: module.UnitsPage })));
const NewsPage = lazy(() => import('@/pages/NewsPage').then((module) => ({ default: module.NewsPage })));
const LinksPage = lazy(() => import('@/pages/LinksPage').then((module) => ({ default: module.LinksPage })));
const IngredientsPage = lazy(() => import('@/pages/catalog/IngredientsPage').then((module) => ({ default: module.IngredientsPage })));
const RecipesPage = lazy(() => import('@/pages/catalog/RecipesPage').then((module) => ({ default: module.RecipesPage })));
const ShoppingListPage = lazy(() => import('@/pages/catalog/ShoppingListPage').then((module) => ({ default: module.ShoppingListPage })));
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((module) => ({ default: module.ProfilePage })));
const CampaignsPage = lazy(() => import('@/pages/CampaignsPage').then((module) => ({ default: module.CampaignsPage })));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage').then((module) => ({ default: module.NotificationsPage })));
const BotPage = lazy(() => import('@/pages/BotPage').then((module) => ({ default: module.BotPage })));
const IntegrationsPage = lazy(() => import('@/pages/IntegrationsPage').then((module) => ({ default: module.IntegrationsPage })));
const CompanyPage = lazy(() => import('@/pages/CompanyPage').then((module) => ({ default: module.CompanyPage })));
const TranslationsPage = lazy(() => import('@/translations/TranslationsPage').then((module) => ({ default: module.TranslationsPage })));
const CommonPhotosPage = lazy(() => import('@/pages/CommonPhotosPage').then((module) => ({ default: module.CommonPhotosPage })));
const SitePage = lazy(() => import('@/pages/SitePage').then((module) => ({ default: module.SitePage })));
const CancellationsPage = lazy(() => import('@/pages/CancellationsPage').then((module) => ({ default: module.CancellationsPage })));
const VisitsPage = lazy(() => import('@/pages/VisitsPage').then((module) => ({ default: module.VisitsPage })));
const StaffPage = lazy(() => import('@/pages/StaffPage').then((module) => ({ default: module.StaffPage })));
const AuditPage = lazy(() => import('@/pages/AuditPage').then((module) => ({ default: module.AuditPage })));
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage').then((module) => ({ default: module.PrivacyPage })));

const HOME_BY_PERMISSION: [string, string][] = [
  ['conversations:manage', '/conversas'],
  ['reservations:manage', '/reservas'],
  ['catalog:manage', '/cardapio'],
];

function HomeRedirect(): ReactNode {
  const { can } = useAuth();
  const target = HOME_BY_PERMISSION.find(([permission]) => can(permission))?.[1] ?? '/reservas';
  return <Navigate to={target} replace />;
}

function Protected({ permission, children }: { permission?: string; children: ReactNode }): ReactNode {
  const { can } = useAuth();
  if (permission && !can(permission)) {
    return <div className="state-view"><h3>Sem permissão</h3><p>Seu perfil não tem acesso a esta tela.</p></div>;
  }
  return children;
}

function RequireSession(): ReactNode {
  const { staff, isRestoring } = useAuth();
  if (isRestoring) return <LoadingState label="Entrando…" />;
  if (!staff) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

export function App(): ReactNode {
  return (
    <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
        <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
          <Route path="/confirmar-email" element={<ConfirmEmailPage />} />
        <Route element={<RequireSession />}>
          <Route index element={<HomeRedirect />} />
          <Route path="conversas/:conversationId?" element={<Protected permission="conversations:manage"><ConversationsPage /></Protected>} />
          <Route path="documentos" element={<Protected permission="conversations:manage"><DocumentsPage /></Protected>} />
          <Route path="whatsapp/respostas" element={<Protected permission="conversations:manage"><WhatsAppQuickRepliesPage /></Protected>} />
          <Route path="whatsapp/conexao" element={<Protected permission="bot:manage"><WhatsAppConnectionPage /></Protected>} />
          <Route path="whatsapp/pos-venda" element={<Protected permission="bot:manage"><PostSalePage /></Protected>} />
          <Route path="clientes/:customerId?" element={<Protected permission="customers:read"><ClientsPage /></Protected>} />
          <Route path="reservas" element={<Protected permission="reservations:manage"><ReservationsPage /></Protected>} />
<Route path="agenda" element={<Protected permission="reservations:manage"><AgendaPage /></Protected>} />
          <Route path="sugestoes" element={<Protected permission="settings:manage"><SuggestionRulesPage /></Protected>} />
          <Route path="cancelamentos" element={<Protected permission="reservations:manage"><CancellationsPage /></Protected>} />
          <Route path="visitas" element={<Protected permission="reservations:manage"><VisitsPage /></Protected>} />
          <Route path="calendario" element={<Protected permission="catalog:manage"><StayCalendarPage /></Protected>} />
          <Route path="pagamentos" element={<Protected permission="reservations:manage"><PaymentsPage /></Protected>} />
          <Route path="contas-a-pagar" element={<Protected permission="company:manage"><ExpensesPage /></Protected>} />
          <Route path="estoque" element={<Protected permission="reservations:manage"><StockPage /></Protected>} />
          <Route path="resultado" element={<Protected permission="company:manage"><FinanceResultPage /></Protected>} />
          <Route path="pedidos" element={<Protected permission="orders:manage"><OrdersPage /></Protected>} />
          <Route path="cardapio" element={<Protected permission="catalog:manage"><CatalogPage /></Protected>} />
          <Route path="cardapio/opcionais" element={<Protected permission="catalog:manage"><AddonsPage /></Protected>} />
          <Route path="cardapio/regras" element={<Protected permission="catalog:manage"><PackageRulesPage /></Protected>} />
          <Route path="cardapio/insumos" element={<Protected permission="catalog:manage"><IngredientsPage /></Protected>} />
          <Route path="cardapio/fichas" element={<Protected permission="catalog:manage"><RecipesPage /></Protected>} />
          <Route path="cardapio/compras" element={<Protected permission="catalog:manage"><ShoppingListPage /></Protected>} />
          <Route path="cardapio/unidades" element={<Protected permission="catalog:manage"><UnitsPage /></Protected>} />
          <Route path="novidades" element={<Protected permission="content:manage"><NewsPage /></Protected>} />
          <Route path="links" element={<Protected permission="content:manage"><LinksPage /></Protected>} />
          <Route path="pacotes" element={<Navigate to="/cardapio" replace />} />
          <Route path="robo" element={<Protected permission="bot:manage"><BotPage /></Protected>} />
          <Route path="notificacoes" element={<Protected permission="bot:manage"><NotificationsPage /></Protected>} />
          <Route path="horario" element={<Navigate to="/empresa#horario" replace />} />
          <Route path="integracoes" element={<Protected permission="company:manage"><IntegrationsPage /></Protected>} />
          <Route path="empresa" element={<Protected permission="settings:manage"><CompanyPage /></Protected>} />
          <Route path="site" element={<Protected permission="settings:manage"><SitePage /></Protected>} />
          <Route path="fotos-comuns" element={<Protected permission="settings:manage"><CommonPhotosPage /></Protected>} />
          <Route path="traducoes" element={<Protected permission="settings:manage"><TranslationsPage /></Protected>} />
          <Route path="perfil" element={<ProfilePage />} />
          <Route path="campanhas" element={<Protected permission="customers:read"><CampaignsPage /></Protected>} />
          <Route path="usuarios" element={<Protected permission="staff:manage"><StaffPage /></Protected>} />
          <Route path="privacidade" element={<Protected permission="customers:write"><PrivacyPage /></Protected>} />
          <Route path="atividade" element={<Protected permission="audit:read"><AuditPage /></Protected>} />
          <Route path="*" element={<HomeRedirect />} />
        </Route>
    </Routes>
  );
}
