// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { useSite } from '../context/SiteContext';
import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import './chatWidgetElement';
import '../styles/site-chat.css';

type SiteChatProps = { readonly sessionId?: string | undefined };

// The robot of the WhatsApp in a chat on the page (same flows, same agenda, same payment); the team answers in the panel when called.
// The SDK element loads only when the company keeps the chat on; `sessionId` is the guest-area conversation opened by the account.
export function SiteChat({ sessionId }: SiteChatProps): ReactNode {
  const state = useSite();
  const site = state.status === 'ready' ? state.site : undefined;
  const isEnabled = site?.siteChat?.isEnabled ?? false;
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    if (!isEnabled) return;
    let isActive = true;
    void import('@adatechnology/web-chat-widget').then(() => { if (isActive) setIsLoaded(true); });
    return () => { isActive = false; };
  }, [isEnabled]);

  if (!site || !isEnabled || !isLoaded) return null;
  const avatar = site.brand.assistantFigureUrl ?? site.brand.markUrl ?? undefined;
  return (
    <ada-chat-widget
      key={sessionId ?? 'visitor'}
      class="site-chat"
      api-base={window.location.origin}
      locale={CURRENT_LOCALE}
      header-title={site.assistant?.name || site.name}
      subtitle={t('site.chat.subtitle')}
      launcher-label={t('site.chat.open')}
      {...(avatar ? { 'avatar-src': avatar } : {})}
      {...(sessionId ? { 'session-id': sessionId } : {})}
    />
  );
}
