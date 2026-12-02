// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Offer } from './offer.types';

const MINIMUM_PACKAGES_SHARING = 2;

// The "Condições" block of the landing page: what applies to the stays in general. A condition written in a single package
// (the bed-linen note of the whole house) belongs to that package's page only; with a single package everything is shown.
export function sharedConditions(offers: readonly Offer[]): readonly string[] {
  if (offers.length < MINIMUM_PACKAGES_SHARING) return [...new Set(offers.flatMap((offer) => offer.rules.map((rule) => rule.label)))];
  const packagesByTopic = new Map<string, { readonly label: string; readonly offerIds: Set<string> }>();
  offers.forEach((offer) => offer.rules.forEach((rule) => {
    const topic = rule.topic ?? rule.label;
    const entry = packagesByTopic.get(topic) ?? { label: rule.label, offerIds: new Set<string>() };
    entry.offerIds.add(offer.id);
    packagesByTopic.set(topic, entry);
  }));
  return [...packagesByTopic.values()].filter((entry) => entry.offerIds.size >= MINIMUM_PACKAGES_SHARING).map((entry) => entry.label);
}
