// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { useSite } from '../../context/SiteContext';
import { findSegmentBySlug, segmentSlugOf } from '../segments';
import { LandingPage } from './LandingPage';
import { SegmentLoading, SegmentPage } from './SegmentPage';

// Catch-all of the showcase: the address of an enabled segment opens its page, anything else keeps the landing as before.
export function SegmentRoute(): ReactNode {
  const state = useSite();
  const slug = segmentSlugOf(useLocation().pathname);
  if (state.status === 'loading' && slug !== undefined) return <SegmentLoading />;
  const segment = state.status === 'ready' ? findSegmentBySlug(state.site.segments, slug) : undefined;
  return segment === undefined ? <LandingPage /> : <SegmentPage key={segment.id} segment={segment} />;
}
