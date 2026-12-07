// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Stripe } from '@stripe/stripe-js';

// Stripe.js is loaded only when a page actually has a Stripe charge to pay (never on every visit), and once per publishable key.
const loaded = new Map<string, Promise<Stripe | null>>();

export function loadStripeFor(publishableKey: string): Promise<Stripe | null> {
  const existing = loaded.get(publishableKey);
  if (existing) return existing;
  const loading = import('@stripe/stripe-js').then(({ loadStripe }) => loadStripe(publishableKey)).catch(() => null);
  loaded.set(publishableKey, loading);
  return loading;
}

// The Payment Element's language: the site's, in the form Stripe knows.
export function stripeLocaleOf(siteLocale: string): 'pt-BR' | 'en' | 'es' | 'zh' {
  if (siteLocale === 'en' || siteLocale === 'es') return siteLocale;
  if (siteLocale.startsWith('zh')) return 'zh';
  return 'pt-BR';
}
