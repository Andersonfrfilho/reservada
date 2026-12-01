// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { marketingAttributions } from '@/infra/database/schema';

import { ATTRIBUTION_KIND, ORIGIN_LABEL } from './marketing.constant';
import type { AttributionOrigin } from './marketing.types';

type AttributionRow = typeof marketingAttributions.$inferSelect;

const GOOGLE_SOURCE = 'google';
const META_SOURCE = 'meta';
const CLICK_TO_WHATSAPP_MEDIUM = 'click_to_whatsapp';

function isGoogleClick(row: AttributionRow): boolean {
  return row.gclid !== null || row.gbraid !== null || row.wbraid !== null;
}

function isMetaClick(row: AttributionRow): boolean {
  return row.fbclid !== null || row.kind === ATTRIBUTION_KIND.META_CTWA;
}

// The pill in the panel and the export columns: the campaign tags when the link had them, otherwise the ad platform the click id belongs to.
export function buildOriginLabel(row: AttributionRow): AttributionOrigin {
  const derivedSource = isGoogleClick(row) ? GOOGLE_SOURCE : isMetaClick(row) ? META_SOURCE : null;
  const source = row.utmSource ?? derivedSource;
  const medium = row.utmMedium ?? (row.kind === ATTRIBUTION_KIND.META_CTWA ? CLICK_TO_WHATSAPP_MEDIUM : null);
  const campaign = row.utmCampaign ?? row.referralHeadline;
  if (row.utmSource !== null) return { label: campaign === null ? row.utmSource : `${row.utmSource} · ${campaign}`, source, medium, campaign };
  if (isGoogleClick(row)) return { label: ORIGIN_LABEL.GOOGLE_ADS, source, medium, campaign };
  if (isMetaClick(row)) return { label: ORIGIN_LABEL.META_ADS, source, medium, campaign };
  return { label: ORIGIN_LABEL.SITE, source, medium, campaign };
}
