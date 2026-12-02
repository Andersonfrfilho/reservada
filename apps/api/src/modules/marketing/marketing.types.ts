// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// What the site sends when it asks for a code (the URL parameters it captured on entry).
export type SiteAttributionFields = {
  readonly utm_source?: string | undefined;
  readonly utm_medium?: string | undefined;
  readonly utm_campaign?: string | undefined;
  readonly utm_term?: string | undefined;
  readonly utm_content?: string | undefined;
  readonly gclid?: string | undefined;
  readonly gbraid?: string | undefined;
  readonly wbraid?: string | undefined;
  readonly fbclid?: string | undefined;
  readonly landingPath?: string | undefined;
};

// Meta's click-to-WhatsApp referral, same field names as the SDK's `WhatsAppMessageReferral` (read structurally until that release is installed).
export type MetaReferral = {
  readonly source_url?: string | undefined;
  readonly source_id?: string | undefined;
  readonly source_type?: string | undefined;
  readonly headline?: string | undefined;
  readonly body?: string | undefined;
  readonly media_type?: string | undefined;
  readonly image_url?: string | undefined;
  readonly video_url?: string | undefined;
  readonly thumbnail_url?: string | undefined;
  readonly ctwa_clid?: string | undefined;
};

export type AttributionOrigin = {
  readonly label: string;
  readonly source: string | null;
  readonly medium: string | null;
  readonly campaign: string | null;
};
