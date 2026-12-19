// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

import { AboutPage } from './about/AboutPage';
import { EnvironmentBanner } from './components/EnvironmentBanner';
import { ThemePresetSwitcher } from './components/ThemePresetSwitcher';
import { TooltipHost } from './components/TooltipHost';
import { LanguageSuggestion } from './i18n/LanguageSuggestion';
import { useLocaleHeadLinks } from './i18n/useLocaleHeadLinks';
import { GuestProvider } from './context/GuestContext';
import { SiteProvider } from './context/SiteContext';
import { ROUTER_BASENAME } from './lib/constants';
import { NewsListPage } from './news/NewsListPage';
import { NewsPostPage } from './news/NewsPostPage';
import { LegalPage } from './legal/LegalPage';
import { ConfirmEmailChangePage } from './pages/ConfirmEmailChangePage';
import { ConfirmEmailPage } from './pages/ConfirmEmailPage';
import { PostSaleOptOutPage } from './pages/PostSaleOptOutPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AccountPage } from './pages/AccountPage';
import { ShowcaseLayout } from './showcase/components/ShowcaseLayout';
import { DetailPage } from './showcase/pages/DetailPage';
import { MenuPage } from './menu/MenuPage';
import { LinksPage } from './links/LinksPage';
import { PayLinkPage } from './pages/PayLinkPage';
import { LandingPage } from './showcase/pages/LandingPage';
import { SegmentRoute } from './showcase/pages/SegmentRoute';
import { ProductsPage } from './showcase/pages/ProductsPage';
import { ShowcaseProvider } from './showcase/ShowcaseContext';

// Routes mirror the prototype pages: landing.html, produtos.html, detalhe.html and conta.html; novidades is the blog.
function LocaleHeadLinks(): null {
  useLocaleHeadLinks();
  return null;
}

export function App(): ReactNode {
  return (
    <BrowserRouter basename={ROUTER_BASENAME}>
      <LocaleHeadLinks />
      <SiteProvider>
        <EnvironmentBanner />
        <TooltipHost />
        <ThemePresetSwitcher />
        <LanguageSuggestion />
        <GuestProvider>
          <ShowcaseProvider>
            <Routes>
              <Route path="conta" element={<AccountPage />} />
              <Route path="conta/confirmar-email" element={<ConfirmEmailPage />} />
              <Route path="nao-receber" element={<PostSaleOptOutPage />} />
              <Route path="pagar" element={<PayLinkPage />} />
              <Route path="conta/confirmar-novo-email" element={<ConfirmEmailChangePage />} />
              <Route path="conta/redefinir-senha" element={<ResetPasswordPage />} />
              <Route path="cardapio" element={<MenuPage />} />
              <Route path="links" element={<LinksPage />} />
              <Route element={<ShowcaseLayout />}>
                <Route index element={<LandingPage />} />
                <Route path="produtos" element={<ProductsPage />} />
                <Route path="detalhe" element={<DetailPage />} />
                <Route path="nossa-historia" element={<AboutPage />} />
                <Route path="privacidade" element={<LegalPage kind="privacy" />} />
                <Route path="termos" element={<LegalPage kind="terms" />} />
                <Route path="exclusao-de-dados" element={<LegalPage kind="deletion" />} />
                <Route path="novidades" element={<NewsListPage />} />
                <Route path="novidades/:slug" element={<NewsPostPage />} />
                <Route path="*" element={<SegmentRoute />} />
              </Route>
            </Routes>
          </ShowcaseProvider>
        </GuestProvider>
      </SiteProvider>
    </BrowserRouter>
  );
}
