// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';

import { ShowcaseState } from '../components/ShowcaseState';
import { useSiteIdentity } from '../../context/SiteContext';
import { useShowcase } from '../ShowcaseContext';
import { AvailabilitySection } from './landing/AvailabilitySection';
import { EventsSection } from './landing/EventsSection';
import { GallerySection } from './landing/GallerySection';
import { HeroSection } from './landing/HeroSection';
import { LocationSection, PaymentSection, ValuesSection } from './landing/LandingExtras';
import { LodgingSection } from './landing/LodgingSection';
import { RestaurantSection } from './landing/RestaurantSection';

// docs/preview/landing.html, section by section; packages come from the catalog.
export function LandingPage(): ReactNode {
  const showcase = useShowcase();
  const { name, tagline } = useSiteIdentity();
  useEffect(() => {
    document.title = tagline === '' ? name : `${name} — ${tagline}`;
  }, [name, tagline]);
  return (
    <main id="topo">
      <HeroSection />
      <AvailabilitySection />
      {showcase.status === 'ready' ? (
        <>
          <LodgingSection offers={showcase.offers.lodging} />
          <RestaurantSection />
          <EventsSection offers={showcase.offers.event} />
        </>
      ) : (
        <ShowcaseState state={showcase} />
      )}
      <GallerySection />
      <PaymentSection />
      <LocationSection />
      <ValuesSection />
    </main>
  );
}
