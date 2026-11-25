// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { useAuth } from '@/auth/AuthContext';
import { AppLayout } from '@/ui/AppLayout';
import { LoadingState } from '@/ui/StateViews';

import { LoginPage } from '@/pages/LoginPage';

const ConversationsPage = lazy(() => import('@/pages/ConversationsPage').then((module) => ({ default: module.ConversationsPage })));
const SimulatorPage = lazy(() => import('@/pages/SimulatorPage').then((module) => ({ default: module.SimulatorPage })));
const ReservationsPage = lazy(() => import('@/pages/ReservationsPage').then((module) => ({ default: module.ReservationsPage })));
const OrdersPage = lazy(() => import('@/pages/OrdersPage').then((module) => ({ default: module.OrdersPage })));
const MenuPage = lazy(() => import('@/pages/MenuPage').then((module) => ({ default: module.MenuPage })));
const PackagesPage = lazy(() => import('@/pages/PackagesPage').then((module) => ({ default: module.PackagesPage })));
const BotPage = lazy(() => import('@/pages/BotPage').then((module) => ({ default: module.BotPage })));
const BusinessHoursPage = lazy(() => import('@/pages/BusinessHoursPage').then((module) => ({ default: module.BusinessHoursPage })));
const SitePage = lazy(() => import('@/pages/SitePage').then((module) => ({ default: module.SitePage })));
const StaffPage = lazy(() => import('@/pages/StaffPage').then((module) => ({ default: module.StaffPage })));
const AuditPage = lazy(() => import('@/pages/AuditPage').then((module) => ({ default: module.AuditPage })));

const HOME_BY_PERMISSION: [string, string][] = [
  ['conversations:manage', '/conversas'],
  ['reservations:manage', '/reservas'],
  ['catalog:read', '/cardapio'],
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
        <Route element={<RequireSession />}>
          <Route index element={<HomeRedirect />} />
          <Route path="conversas/:conversationId?" element={<Protected permission="conversations:manage"><ConversationsPage /></Protected>} />
          <Route path="simulador" element={<Protected permission="simulator:use"><SimulatorPage /></Protected>} />
          <Route path="reservas" element={<Protected permission="reservations:manage"><ReservationsPage /></Protected>} />
          <Route path="pedidos" element={<Protected permission="orders:manage"><OrdersPage /></Protected>} />
          <Route path="cardapio" element={<Protected permission="catalog:read"><MenuPage /></Protected>} />
          <Route path="pacotes" element={<Protected permission="catalog:read"><PackagesPage /></Protected>} />
          <Route path="robo" element={<Protected permission="bot:manage"><BotPage /></Protected>} />
          <Route path="horario" element={<Protected permission="settings:manage"><BusinessHoursPage /></Protected>} />
          <Route path="site" element={<Protected permission="settings:manage"><SitePage /></Protected>} />
          <Route path="usuarios" element={<Protected permission="staff:manage"><StaffPage /></Protected>} />
          <Route path="atividade" element={<Protected permission="audit:read"><AuditPage /></Protected>} />
          <Route path="*" element={<HomeRedirect />} />
        </Route>
    </Routes>
  );
}
