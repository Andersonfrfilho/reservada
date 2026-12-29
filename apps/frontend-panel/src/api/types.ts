// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { WelcomeBody } from '../../../api/src/shared/booking/welcomeDraft';
import type { AddonRules, AddonView } from '../../../api/src/shared/booking/addons';
import type { Gender } from '../../../api/src/shared/booking/welcomeOptions';

export type { AddonRules, AddonView };
export type ReservationAddon = { productId: string; label: string; priceCents: number | null };

export type Role = 'owner' | 'manager' | 'front_desk';
export type Permission =
  | 'conversations:manage' | 'reservations:manage' | 'orders:manage' | 'catalog:read' | 'catalog:manage' | 'content:manage'
  | 'bot:manage' | 'settings:manage' | 'staff:manage' | 'audit:read' | 'simulator:use';

export type StaffMe = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
  readonly permissions: readonly string[];
  readonly tenant: { readonly id: string; readonly name: string; readonly slug: string; readonly timezone: string };
  readonly isSimulatorEnabled: boolean;
};

export type LoginResult = { accessToken: string; expiresInSeconds: number; staff: StaffMe };

export type MessageOption = { id: string; title: string; description?: string };
export type Message = {
  id: string;
  direction: 'inbound' | 'outbound';
  author: 'contact' | 'bot' | 'staff';
  staffName: string | null;
  kind: 'text' | 'buttons' | 'list' | 'interactive_reply' | 'template' | 'unsupported';
  body: string;
  options: MessageOption[];
  createdAt: string;
};

export type ReservationKind = 'lodging' | 'event' | 'restaurant';
export type ReservationStatus = 'pending' | 'awaiting_payment' | 'payment_confirming' | 'confirmed' | 'expired' | 'refused' | 'cancelled';
export type ReservationChannel = 'whatsapp' | 'site' | 'panel' | 'ota';
export type ReservationInput = {
  kind: Exclude<ReservationKind, 'restaurant'>;
  packageId: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string | null;
  // The group: adults + children, one age (0-17) per child; the total (`guests`) is their sum.
  adults: number;
  children: number;
  childrenAges: number[];
  // Months (1-11) of each child under 1 year, parallel to `childrenAges` (null = not told), and the cribs the house puts for babies (0-2).
  childrenMonths: (number | null)[];
  cribsNeeded: number;
  notes: string;
  // A pet comes along: read only by a package whose profiles follow the party.
  hasPet?: boolean;
} & Partial<WelcomeBody>;
export type BillingCompany = {
  cnpj: string; cnpjFormatted: string; legalName: string; tradeName: string; cnpjStatus: string | null; isCnpjVerified: boolean;
  address: { postalCode: string; street: string; streetNumber: string; complement: string; district: string; city: string; state: string } | null;
};
export type PaymentMethod = 'pix' | 'card' | 'boleto';
// `listPriceCents`, `offer` and `couponDiscountCents` are the discounts the quote applied when the hold was placed (null when the hold came from a request that already had its price).
export type ReservationHold = {
  expiresAt: string | null; paymentMethod: PaymentMethod; totalCents: number; depositCents: number; balanceCents: number; balanceDueOn: string | null;
  listPriceCents: number | null; offer: { name: string; discountCents: number } | null; couponDiscountCents: number | null;
};
export type Reservation = Omit<ReservationInput, 'kind'> & {
  kind: ReservationKind;
  guests: number;
  reservedTime: string | null;
  requestType: 'reservation' | 'quote';
  id: string;
  code: string;
  channel: ReservationChannel;
  status: ReservationStatus;
  statusNote: string;
  packageName: string | null;
  guestPhoneFormatted: string;
  // Spec 006: occupancy profile picked and the estimate at request time (the team confirms the final value).
  priceOptionLabel: string | null;
  estimatedPriceCents: number | null;
  couponCode: string | null;
  couponDiscountPercent: number | null;
  discountedPriceCents: number | null;
  // Terms fixed when the request became a paid pre-reservation; null otherwise.
  hold: ReservationHold | null;
  companionsCount: number;
  // The list only flags that the guest left a surprise; the content is in the detail.
  hasSurprise: boolean;
  addons: ReservationAddon[];
  billingKind: 'person' | 'company';
  company: BillingCompany | null;
  companionDocumentsMasked: string[];
  conversationId: string | null;
  // Where the request came from (ad click, campaign); read-only, null without a tracked origin.
  origin: { label: string; source: string | null; medium: string | null; campaign: string | null } | null;
  createdAt: string;
  updatedAt: string;
};
export type CompanionAgeGroup = 'adult' | 'child';
export type CompanionDocumentKind = 'cpf' | 'cnpj' | 'rg';
export type Companion = {
  id: string; name: string; ageGroup: CompanionAgeGroup; slot: number; childAge: number | null; dietaryNotes: string; notes: string; gender: Gender | null; birthDate: string | null;
  // The document only ever comes masked; `phone` is digits with the country code.
  documentKind: CompanionDocumentKind | null; documentMasked: string | null; phone: string | null; phoneFormatted: string | null;
};
// `id` without `document` keeps the stored document (company bookings only).
export type CompanionInput = Pick<Companion, 'name' | 'ageGroup' | 'childAge' | 'dietaryNotes' | 'notes'> & { id?: string; slot?: number; gender?: Gender | null; birthDate?: string | null; document?: string | null; phone?: string | null };
export type AuditEntry = {
  id: string;
  action: string;
  actorName: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  targetKind?: string;
  targetId?: string;
};
// State of the guest's site account (never the address or the number); null = the reservation has no account.
export type GuestAccountState = { readonly isEmailVerified: boolean; readonly isPhoneVerified: boolean };
// `canPlaceHold`: the company takes paid pre-reservations and this request can become one.
export type ReservationDetail = Reservation & { welcome: WelcomeBody; companions: Companion[]; history: AuditEntry[]; guestAccount: GuestAccountState | null; canPlaceHold: boolean };
export type ReplySuggestion = { conversationId: string | null; text: string; isWindowOpen: boolean };
export type Pagination = { total: number; page: number; perPage: number };
export type Paged<TItem> = { data: TItem[]; pagination: Pagination };

export type OrderStatus = 'pending' | 'confirmed' | 'cancelled' | 'delivered';
export type OrderChannel = 'whatsapp' | 'site';
export type AdvanceOrder = {
  id: string;
  code: string;
  customerName: string;
  contactPhoneFormatted: string;
  conversationId: string | null;
  scheduledFor: string;
  scheduledTime: string;
  people: number;
  notes: string;
  status: OrderStatus;
  preparedAt: string | null;
  channel: OrderChannel;
  reservationId: string | null;
  reservationCode: string | null;
  totalCents: number;
  // Paid at the restaurant (`on_site`), an online payment still to make (`awaiting_payment`) or paid online (`paid`, with the way: pix | card).
  payment: { mode: 'on_site' | 'online'; status: 'on_site' | 'awaiting_payment' | 'paid'; method: string | null; paidAt: string | null };
  items: { name: string; unitPriceCents: number; quantity: number; note: string; minimumAge: number | null }[];
  customerAge: number | null;
  createdAt: string;
};

export type PackageCategory = 'lodging' | 'event';
type PackageInput = {
  category: PackageCategory;
  name: string;
  priceCents: number | null;
  priceNote: string;
  includes: string;
  capacity: string;
  notes: string;
  position: number;
  isPaused: boolean;
};
export type ServicePackage = PackageInput & { id: string };

export type FaqInput = { question: string; answer: string; keywords: string[]; isActive: boolean; position: number };
export type FaqEntry = FaqInput & { id: string };

export type BusinessHoursEntry = { weekday: number; opensAt: string; closesAt: string };
export type BusinessException = { date: string; kind: 'closed' | 'special'; label: string; intervals: { opensAt: string; closesAt: string }[] };
export type BusinessSchedule = { entries: BusinessHoursEntry[]; exceptions: BusinessException[] };
export type SocialLinks = { instagram?: string; facebook?: string; tiktok?: string; youtube?: string; x?: string; linkedin?: string; google?: string; whatsapp?: string };
export type Announcement = {
  isEnabled: boolean;
  title: string;
  message: string;
  discountText: string;
  conditions: string;
  buttonLabel: string;
  buttonUrl: string;
  startsOn: string | null;
  endsOn: string | null;
};
export type RestaurantPresentation = {
  title: string;
  headline: string;
  summary: string;
  hours: string[];
  highlights: string[];
  amenities: string[];
  openToVisitors: boolean;
};
export type SiteValue = { icon?: string; title: string; text: string };
export type HeroHighlight = { icon?: string; label: string };
export type StayPresentation = { checkIn: string; checkOut: string; breakfast: string; notice?: string; seasonNoticeDays?: number };
export type AmbientSoundSettings = { isEnabled: boolean; isAnimated?: boolean; isBirdsEnabled?: boolean; startsAutomatically?: boolean };
export type AmbientAudioState = { audioUrl: string | null };
export type EventSpacePresentation = {
  hours: string;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  spaces?: { name: string; description: string }[];
  highlights?: { icon?: string; label: string }[];
  ctaLabel?: string;
  ctaHelp?: string;
  packagesTitle?: string;
  isVisitRequestEnabled?: boolean;
};
export type SiteSegmentSetting = { id: string; slug: string; isEnabled: boolean; title: string; intro: string; seoTitle: string; seoDescription: string; packageIds: string[]; imageId?: string };
export type LodgingPresentation = { title: string };
export type NewsPresentation = { title: string };
export type GalleryPresentation = { title: string };
export const PAYMENT_METHOD_KEYS = ['pix', 'debit', 'credit', 'cash', 'bank-transfer', 'boleto'] as const;
export type PaymentMethodKey = (typeof PAYMENT_METHOD_KEYS)[number];
export type SiteLocation = { latitude?: number; longitude?: number; mapsUrl?: string; routeUrl: string };
export type SiteLocationInput = { mapsUrl: string; latitude: number | null; longitude: number | null };
export type SiteSettings = {
  socialLinks: SocialLinks;
  metaPixelId: string;
  googleTagId: string;
  googleTagManagerId?: string;
  googleAdsId?: string;
  googleAdsConversionLabels?: Record<string, string>;
  tagline?: string;
  cityLabel?: string;
  regionLabel?: string;
  restaurant?: RestaurantPresentation;
  values?: SiteValue[];
  heroHighlights?: HeroHighlight[];
  stay?: StayPresentation;
  eventSpace?: EventSpacePresentation;
  segments?: SiteSegmentSetting[];
  lodging?: LodgingPresentation;
  news?: NewsPresentation;
  gallery?: GalleryPresentation;
  paymentMethods?: PaymentMethodKey[];
  about?: AboutPage;
  menuNotice?: MenuNotice;
  tableBooking?: TableBookingSettings;
  ambientSound?: AmbientSoundSettings;
  announcement: Announcement;
  location?: SiteLocation;
};
// Pop-up of the table menu (/cardapio), shown once per visit.
export type MenuNotice = { isEnabled: boolean; title: string; message: string; buttonLabel: string };
// Named periods of table-booking times; `weekdays` (0 = Sunday) empty or absent = every day.
export type TableSlotPeriod = { label: string; times: string[]; weekdays?: number[] };
export type TableBookingSettings = { slots: TableSlotPeriod[]; isPublicEnabled?: boolean };
export type AboutPage = { isEnabled: boolean; title: string; summary: string; body: string };
export type SiteSettingsInput = Omit<SiteSettings, 'location'> & { location: SiteLocationInput };

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'inactive';
  isLocked: boolean;
  lastLoginAt: string | null;
  // Short-lived signed URL; null = no photo (the screen shows the initial).
  avatarUrl: string | null;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
};
