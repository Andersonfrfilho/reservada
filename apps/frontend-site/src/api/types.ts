// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageDetails } from '../../../api/src/shared/booking/packageDetails.types';
import type { AddonView } from '../../../api/src/shared/booking/addons';
import type { WelcomeBody } from '../../../api/src/shared/booking/welcomeDraft';
import type { Gender } from '../../../api/src/shared/booking/welcomeOptions';
import type { PresetColors, RuntimeTheme } from '../lib/applyTheme';

export type ReservationKind = 'lodging' | 'event';
export type GuestReservationKind = ReservationKind | 'restaurant';
export type ReservationStatus = 'pending' | 'awaiting_payment' | 'payment_confirming' | 'confirmed' | 'expired' | 'refused' | 'cancelled';

export type Announcement = {
  readonly title: string;
  readonly message: string;
  readonly discountText: string;
  readonly conditions: string;
  readonly buttonLabel: string;
  readonly buttonUrl: string;
  readonly startsOn: string;
  readonly endsOn: string;
};

export type PublicPackage = {
  readonly id: string;
  readonly name: string;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly includes: string;
  readonly capacity: number | null;
};

export type SocialLinks = Partial<Record<'instagram' | 'facebook' | 'tiktok' | 'youtube' | 'x' | 'linkedin' | 'google' | 'whatsapp', string>>;

export type SiteLocation = {
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly routeUrl: string;
};

export type SiteRestaurant = {
  readonly title: string;
  readonly headline: string;
  readonly summary: string;
  readonly hours: readonly string[];
  readonly highlights: readonly string[];
  readonly amenities: readonly string[];
  readonly openToVisitors: boolean;
};

export type SiteValue = { readonly icon?: string; readonly title: string; readonly text: string };

export type SiteHeroHighlight = { readonly icon?: string; readonly label: string };

export type SiteStay = { readonly checkIn: string; readonly checkOut: string; readonly breakfast: string; readonly notice?: string; readonly seasonNoticeDays?: number };

// "Nossa história" (spec 006): markdown page, off unless the company turned it on.
export type SiteAbout = { readonly isEnabled: boolean; readonly title: string; readonly summary: string; readonly body: string };

// Pop-up of the table menu (/cardapio); the API sends it with `isEnabled: false` when the company has none.
export type SiteMenuNotice = { readonly isEnabled: boolean; readonly title: string; readonly message: string; readonly buttonLabel: string };

// Named periods of table-booking times; empty means every half hour inside the opening hours.
export type SiteTablePeriod = { readonly label: string; readonly times: readonly string[]; readonly weekdays?: readonly number[] };
export type SiteTableBooking = { readonly slots: readonly SiteTablePeriod[]; readonly isPublicEnabled?: boolean };

export type SiteEventSpace = {
  readonly hours: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly spaces: readonly { readonly name: string; readonly description: string }[];
  readonly highlights: readonly { readonly icon?: string; readonly label: string }[];
  readonly ctaLabel: string;
  readonly ctaHelp: string;
  readonly packagesTitle: string;
  readonly isVisitRequestEnabled: boolean;
};

// An SEO landing page the company turned on (served by the API only when enabled): its address, text, packages and photo.
export type SiteSegment = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly intro: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly packageIds: readonly string[];
  readonly imageUrl: string | null;
};

export type SitePresentation = {
  readonly about: SiteAbout;
  readonly restaurant: SiteRestaurant;
  readonly values: readonly SiteValue[];
  readonly heroHighlights: readonly SiteHeroHighlight[];
  readonly stay: SiteStay;
  readonly eventSpace: SiteEventSpace;
  // Absent on older payloads; the API sends only the enabled segments.
  readonly segments?: readonly SiteSegment[];
  readonly lodging: { readonly title: string };
  // `title` empty = the product's own word; `hasPosts` false hides the news link everywhere.
  readonly news: { readonly title: string; readonly hasPosts: boolean };
  readonly gallery: { readonly title: string };
  readonly paymentMethods: readonly string[];
  readonly ambientSound?: { readonly isEnabled: boolean; readonly isAnimated?: boolean; readonly isBirdsEnabled?: boolean; readonly startsAutomatically?: boolean; readonly audioUrl?: string | null };
  readonly menuNotice?: SiteMenuNotice;
  readonly tableBooking?: SiteTableBooking;
  // `isEnabled` false hides the "Surpresa de boas-vindas" section everywhere; absent means on.
  readonly welcomeSurprise?: { readonly isEnabled: boolean };
  // `isUndecidedAllowed` false removes "Ainda não sei" from every package choice; absent means on.
  readonly packageChoice?: { readonly isUndecidedAllowed: boolean };
  // The robot's chat on the site and in the guest area; absent means off (older payloads).
  readonly siteChat?: { readonly isEnabled: boolean };
  readonly booking?: { readonly isPrepaidEnabled: boolean; readonly isOrderPaymentEnabled?: boolean; readonly isPaymentDetailInSummary?: boolean };
};

export type BusinessInterval = { readonly opensAt: string; readonly closesAt: string };
export type PublicBusinessDay = { readonly date: string; readonly isClosed: boolean; readonly label: string; readonly intervals: readonly BusinessInterval[] };
export type PublicBusinessHours = {
  readonly weekly: readonly { readonly weekday: number; readonly intervals: readonly BusinessInterval[] }[];
  readonly days: readonly PublicBusinessDay[];
};

export type PhotoDetail = { readonly id?: string; readonly altText: string; readonly focalPoint: { readonly x: number; readonly y: number } };

export type SiteBrand = Readonly<Record<'logoUrl' | 'markUrl' | 'lightUrl' | 'faviconUrl', string | null>> & { readonly assistantAvatarUrl?: string | null; readonly assistantFigureUrl?: string | null };

// The robot's persona on the public site: its name and whether its figure peeks from the WhatsApp button.
export type SiteAssistant = { readonly name: string; readonly isFabPeekEnabled: boolean };

export type ThemePresetOption = { readonly id: string; readonly label: string; readonly tokens: PresetColors };

export type SiteData = SitePresentation & {
  readonly name: string;
  // The company's IANA time zone (deadlines and clocks shown to the guest); absent on older payloads.
  readonly timeZone?: string;
  readonly brand: SiteBrand;
  readonly assistant?: SiteAssistant;
  readonly theme?: RuntimeTheme;
  // Palettes to compare on staging; the API sends none in production.
  readonly themePresets?: readonly ThemePresetOption[];
  readonly photos: { readonly hero: readonly string[]; readonly gallery: readonly string[]; readonly restaurant: readonly string[]; readonly common?: readonly string[] };
  // Parallel to `photos`: alt text and focal point set in the panel's photo editor (absent on older payloads).
  readonly photoDetails?: { readonly hero: readonly PhotoDetail[]; readonly gallery: readonly PhotoDetail[]; readonly restaurant: readonly PhotoDetail[]; readonly common?: readonly PhotoDetail[] };
  readonly tagline: string;
  readonly cityLabel: string;
  readonly regionLabel: string;
  readonly socialLinks: SocialLinks;
  readonly metaPixelId: string | null;
  readonly googleTagId: string | null;
  readonly googleTagManagerId?: string | null;
  readonly googleAdsId?: string | null;
  readonly googleAdsConversionLabels?: Readonly<Record<string, string>>;
  readonly announcement: Announcement | null;
  readonly location: SiteLocation | null;
  readonly packages: { readonly lodging: readonly PublicPackage[]; readonly event: readonly PublicPackage[] };
};

export type GuestMe = {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly phoneVerified: boolean;
  readonly isActivated: boolean;
  // Only on GET /guests/me: the company asks for e-mail and phone before data-changing actions.
  readonly activationRequired?: boolean;
  readonly hasPassword: boolean;
  readonly phone: string;
  readonly cpfMasked: string | null;
  // Agreed to personalised offers (separate from the privacy consent); revocable in the profile.
  readonly offersConsent: boolean;
  // Id of the profile photo (cache-buster for the guest-only photo URL); null = no photo; absent on an older API.
  readonly photoVersion?: string | null;
  // Only on GET /guests/me: the deploy has a Google Calendar provider and the company turned the guest calendar on. Absent = not offered.
  readonly googleCalendarAvailable?: boolean;
  // Only when available: the guest already has a connection, so the card's skeleton can take the connected size. Absent = unknown.
  readonly googleCalendarConnected?: boolean;
};

// `unknown`: the server could not read the charges; the diagram then never claims a payment or its absence.
export type GuestPaymentOutcome = 'received' | 'issue' | 'unknown';

export type GuestReservation = {
  readonly code: string;
  readonly kind: GuestReservationKind;
  readonly packageId: string | null;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths: readonly (number | null)[];
  readonly cribsNeeded: number;
  readonly reservedTime: string | null;
  readonly status: ReservationStatus;
  readonly statusLabel: string;
  readonly billingKind: 'person' | 'company';
  readonly companyTradeName: string | null;
  // Opted in to personalised offers on this booking: the guest area then lists the suggestions the owner allowed.
  readonly hasOffersConsent: boolean;
  // Set for a prepaid hold (how the guest chose to pay); null on the request path.
  readonly paymentMethod: 'pix' | 'card' | 'boleto' | null;
  readonly holdExpiresAt: string | null;
  // The money of a prepaid hold that waits or is confirmed: `received`, or `issue` (refunded or contested, none standing); null when nothing was paid.
  readonly paymentOutcome: GuestPaymentOutcome | null;
  // The security deposit this reservation owes (booked inside the cancellation deadline); null when none.
  readonly securityDepositCents?: number | null;
  readonly createdAt: string;
  // Last change (ISO): the revision of the .ics the guest saves (SEQUENCE).
  readonly updatedAt: string;
};

export type GuestCompanion = {
  readonly id: string;
  readonly name: string;
  readonly ageGroup: 'adult' | 'child';
  readonly slot: number;
  readonly childAge: number | null;
  readonly dietaryNotes: string;
  readonly notes: string;
  readonly gender: Gender | null;
  readonly birthDate: string | null;
  readonly documentKind: 'cpf' | 'cnpj' | 'rg' | null;
  // The server only ever returns the last characters of a document.
  readonly documentMasked: string | null;
  readonly phone: string | null;
  readonly phoneFormatted: string | null;
};

export type GuestCompanionBody = {
  readonly id?: string;
  readonly slot?: number;
  readonly name: string;
  readonly ageGroup: 'adult' | 'child';
  readonly childAge: number | null;
  readonly dietaryNotes: string;
  readonly notes: string;
  readonly gender: Gender | null;
  readonly birthDate: string | null;
  readonly document?: string;
  readonly phone?: string;
};

export type CompanyBillingBody = { readonly kind: 'company'; readonly cnpj: string; readonly legalName?: string };

export type CompanyLookup =
  | { readonly status: 'unavailable'; readonly cnpj: string; readonly cnpjFormatted: string }
  | { readonly status: 'found'; readonly cnpj: string; readonly cnpjFormatted: string; readonly legalName: string; readonly tradeName: string; readonly registrationStatus: string; readonly isActive: boolean };

export type RescheduleBlockReason = 'status' | 'price_fixed' | 'kind' | 'limit' | 'too_late';

export type RescheduleState = {
  readonly isAllowed: boolean;
  readonly reason?: RescheduleBlockReason;
  readonly changesUsed: number;
  readonly maximumChanges: number;
  readonly minimumDays: number;
  readonly lastChangeDate: string;
};

export type RescheduleOptions = { readonly state: RescheduleState; readonly occupiedRanges: readonly BookedRange[] };

export type CancellationOptions = {
  readonly code: string; readonly canCancel: boolean; readonly reason: 'window_closed' | 'not_paid' | 'not_confirmed' | 'already_requested' | null;
  readonly deadlineDays: number; readonly lastDay: string; readonly daysBefore: number; readonly paidCents: number;
  readonly suggestion: { readonly percent: number; readonly refundCents: number; readonly retainedCents: number };
  readonly alternatives: readonly { readonly checkIn: string; readonly checkOut: string }[];
  readonly block: { readonly cancelledThisYear: number; readonly limit: number; readonly isBlocked: boolean };
};
export type CancellationRequest = { readonly id: string; readonly status: 'requested' | 'approved' | 'declined'; readonly approvedRefundCents: number | null; readonly decisionNote: string | null };
export type RescheduleBody = { readonly checkIn: string; readonly checkOut: string | null; readonly time: string | null };

export type RescheduleResult = {
  readonly code: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly reservedTime: string | null;
  readonly status: ReservationStatus;
  readonly state: RescheduleState;
};

// Added to every conversion request: the id shared with the browser pixel and, when the visitor accepted ads cookies, the consent flag and Meta's own cookies.
export type MarketingFields = {
  readonly marketingEventId?: string;
  readonly attributionCode?: string;
  readonly adsConsent?: true;
  readonly metaBrowserId?: string;
  readonly metaClickId?: string;
};

export type ReservationRequestBody = {
  readonly kind: ReservationKind;
  readonly packageId: string | null;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly guestCpf?: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths: readonly (number | null)[];
  readonly cribsNeeded: number;
  readonly notes: string;
  readonly acceptsPrivacy: true;
  // Cloudflare Turnstile token, only when the deploy turned the captcha on.
  readonly captchaToken?: string;
  // Separate opt-in, unticked by default; absent = no.
  readonly offersConsent?: boolean;
  readonly couponCode?: string;
  // The security deposit term the guest read and ticked: required by a stay inside the cancellation deadline.
  readonly securityDepositTermVersion?: string;
  // Pay the whole total now instead of the deposit.
  readonly payInFull?: boolean;
  readonly paymentMethod?: 'pix' | 'card' | 'boleto';
  readonly billing?: CompanyBillingBody;
  readonly companions?: readonly GuestCompanionBody[];
} & Partial<WelcomeBody> & MarketingFields;

// Nights held by confirmed reservations; `to` is exclusive (the check-out day, or the day after an event).
export type BookedRange = { readonly from: string; readonly to: string };

export type QuoteRequestBody = Omit<ReservationRequestBody, 'guestEmail'> & { readonly guestEmail: string | null };

// The open coupon campaign (banner and dialog); the code itself is only given to who leaves a contact.
export type PublicCampaign = {
  readonly title: string;
  readonly text: string;
  readonly discountPercent: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  // On: the discount applies by itself; off: the card advertises it and the booking needs the coupon.
  readonly isAutomatic: boolean;
  readonly terms: string;
  // False for an automatic campaign: the discount needs no coupon, so there is no contact to ask for.
  readonly capturesLeads: boolean;
};
export type CouponEligibility = { readonly isEligible: boolean };
export type CouponEligibilityBody = { readonly phone?: string; readonly email?: string; readonly captchaToken?: string };
export type CouponLeadBody = { readonly name: string; readonly phone: string; readonly email: string; readonly acceptsPrivacy: true };
export type CouponGrant = { readonly outcome: 'created' | 'already-registered'; readonly couponCode: string | null; readonly discountPercent: number; readonly validTo: string | null };
// What the site reads of `POST /quotes`: the price of a stay, computed by the server (the site never prices a stay itself).
export type StayQuoteBody = {
  readonly packageId: string; readonly checkIn: string; readonly checkOut: string | null; readonly adults: number; readonly childrenAges: readonly number[];
  readonly hasPet?: boolean | undefined; readonly priceOptionKey?: string | null | undefined; readonly couponCode?: string | undefined;
  // What the form already holds: lets the quote apply the one-use-per-person rule the reservation applies.
  readonly contact?: { readonly phone?: string | undefined; readonly email?: string | undefined } | undefined;
};
// `listPriceCents` is the price before any discount and `totalCents` what is paid; the offer carries only its name and discount.
export type StayQuoteView =
  | {
    readonly status: 'priced'; readonly subtotalCents: number; readonly listPriceCents: number; readonly totalCents: number; readonly optionLabel: string | null;
    readonly isPrepaidBookingEnabled: boolean; readonly willHold: boolean; readonly depositCents: number; readonly balanceCents?: number; readonly balanceDueOn?: string | null; readonly holdExpiresAt?: string | null;
    readonly paymentMethods?: readonly ('pix' | 'card' | 'boleto')[]; readonly pixDiscountPercent?: number; readonly pixDiscountCents?: number; readonly boletoHoldExpiresAt?: string | null;
    readonly securityDeposit?: SecurityDepositRequirement | null;
    readonly offer: { readonly name: string; readonly discountCents: number } | null;
    readonly coupon: { readonly code: string; readonly status: 'applied' | 'invalid' | 'superseded'; readonly discountCents: number; readonly message: string | null } | null;
  }
  | { readonly status: 'on_request' };

export type CouponCheck = { readonly couponCode: string; readonly discountPercent: number };

export type VisitOccasion = 'wedding' | 'birthday' | 'party' | 'corporate' | 'other';
export type VisitRequestBody = {
  readonly guestName: string; readonly guestPhone: string; readonly eventDate: string; readonly guests: number; readonly occasionKind: VisitOccasion; readonly occasionNote?: string;
  readonly visitDate?: string; readonly visitTime?: string; readonly message: string; readonly acceptsPrivacy: true;
};
export type VisitRequestResult = { readonly code: string; readonly status: 'pending' };

export type ReservationHold = {
  readonly expiresAt: string | null; readonly paymentMethod: 'pix' | 'card' | 'boleto';
  readonly totalCents: number; readonly depositCents: number; readonly balanceCents: number; readonly balanceDueOn: string | null;
};
// What the guest needs to pay one charge: no provider ids. A paid charge carries no codes.
export type GuestCharge = {
  readonly purpose: string; readonly kind: 'pix' | 'payment_link' | 'boleto' | 'embedded'; readonly status: string; readonly amountCents: number; readonly currency: string; readonly dueAt: string | null;
  readonly pix: { readonly copyPaste: string; readonly qrCodeBase64: string | null } | null;
  readonly paymentUrl: string | null;
  readonly boleto: { readonly url: string | null; readonly identificationField: string | null; readonly barCode?: string | null } | null;
  // Paid in the page (Stripe Payment Element: card, Apple Pay, Google Pay). The client secret only confirms this one payment.
  readonly embedded?: { readonly provider: 'stripe'; readonly publishableKey: string; readonly clientSecret: string } | null;
  // The gateway holding the charge; a card of `asaas` is typed on our own form and may be split (`installmentOptions`, 1x up to the company's maximum).
  readonly provider?: string;
  readonly installmentOptions?: readonly { readonly count: number; readonly installmentCents: number; readonly totalCents: number }[] | null;
  // What the company's Pix discount took off this charge (`amountCents` is already net); 0 or absent when none.
  readonly pixDiscountCents?: number;
  // On a card charge: what the same payment costs by Pix (a coupon only Pix can use); absent when there is no discount.
  readonly pixOffer?: { readonly amountCents: number; readonly discountCents: number; readonly percent: number } | null;
};
// Only present when the company charges its pre-reservations (a tested Stripe connection): `charge_pending` is a charge still being made (the team is told if it fails).
export type GuestPayment = {
  readonly state: 'none' | 'charge_pending' | 'charge_failed' | 'ready' | 'paid' | 'clearing' | 'refunded' | 'balance_due'; readonly charges: readonly GuestCharge[];
  // The Stripe charge behind the Apple Pay / Google Pay buttons, shown next to the card paid on Asaas.
  readonly wallet?: GuestCharge | null;
  // The security deposit's own charge, apart from the stay's.
  readonly securityDeposit?: GuestCharge | null;
};
// A stay booked inside the cancellation deadline owes a security deposit and its term (T3.5).
export type SecurityDepositRequirement = { readonly amountCents: number; readonly cancellationDeadlineDays: number };
export type SecurityDepositTerm = { readonly version: string; readonly text: string; readonly amountCents: number; readonly cancellationDeadlineDays: number };
export type GuestSecurityDeposit = { readonly isRequired: boolean; readonly amountCents: number; readonly acceptedAt: string | null; readonly term: { readonly version: string; readonly text: string } | null };
// `hold` comes back when the company holds the dates until the deposit is paid; otherwise the request waits for the team.
// What the payment page opened by the e-mail / chat link needs: the reservation's identity and what is owed, never the guest's own data.
export type PaymentLinkView = { readonly code: string; readonly status: string; readonly packageName: string | null; readonly checkIn: string; readonly checkOut: string | null; readonly hold: ReservationHold | null; readonly payment: GuestPayment };
export type ReservationRequestResult = { readonly code: string; readonly status: 'pending' | 'awaiting_payment'; readonly hold?: ReservationHold | null; readonly payment?: GuestPayment | null; readonly statusToken?: string };

export type PackageCategory = 'lodging' | 'event';

export type { PackageDetails };

export type ShowcasePackage = {
  readonly id: string;
  readonly category: PackageCategory;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number | null;
  readonly priceNote: string;
  readonly includes: string;
  readonly capacity: string;
  readonly notes: string;
  readonly amenities: string;
  readonly photoUrl: string | null;
  // Booking rules, prices and content (spec 006); absent on an older API.
  readonly details?: PackageDetails;
  readonly holdsCheckoutDay?: boolean;
};

export type ShowcaseMenuItem = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
  readonly photoUrl: string | null;
  // Who may order it; absent on an older API.
  readonly minimumAge?: number | null;
  readonly audience?: 'everyone' | 'staying_guests';
  // Side dishes served with it; absent on an older API.
  readonly accompaniments?: string;
  // How many sides the dish includes, and whether the item is a side only sold with such a dish; absent on an older API.
  readonly includedSides?: number;
  readonly isSoldWithDish?: boolean;
  readonly serves?: number;
};

// An optional extra of the company ("Opcionais"), the way the public showcase sends it: its group is the company's own.
export type ShowcaseAddon = Omit<AddonView, 'isPaused'>;

export type ShowcaseData = {
  readonly packages: readonly ShowcasePackage[];
  readonly addons?: readonly ShowcaseAddon[];
  readonly menu: { readonly sections: readonly { readonly name: string; readonly items: readonly ShowcaseMenuItem[] }[] };
};

export type OrderLineBody = { readonly menuItemId: string; readonly quantity: number; readonly note: string };

export type TableBookingBody = {
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly guestCpf?: string;
  readonly date: string;
  readonly time: string;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly notes: string;
  readonly items: readonly OrderLineBody[];
  readonly acceptsPrivacy: true;
  readonly offersConsent?: boolean;
  readonly companions?: readonly GuestCompanionBody[];
} & Partial<WelcomeBody> & MarketingFields;

export type StayOrderBody = {
  readonly reservationCode: string;
  readonly date: string;
  readonly time: string;
  readonly people: number;
  readonly notes: string;
  readonly items: readonly OrderLineBody[];
  // `online`: the guest goes on to pay it right after sending; the default is paying at the restaurant.
  readonly paymentMode?: 'on_site' | 'online';
  // Asked inline when a chosen dish has a minimum age; the server keeps it on the stay.
  readonly birthDate?: string;
} & MarketingFields;

export type SiteBookingResult = { readonly code: string; readonly status: string; readonly orderCode: string | null };

export type MenuSections = { readonly sections: readonly { readonly name: string; readonly items: readonly ShowcaseMenuItem[] }[] };

export type LegalPageKind = 'privacy' | 'terms' | 'deletion';
export type LegalPageData = {
  readonly kind: LegalPageKind;
  readonly title: string;
  readonly description: string;
  readonly markdown: string;
  readonly updatedLabel: string;
};

export type DeletionRequestState = { readonly status: 'none' | 'pending' | 'completed' | 'declined'; readonly requestedAt: string | null; readonly deadlineOn: string | null };

export type PhoneVerificationStart = {
  readonly method: string;
  readonly isFallback: boolean;
  readonly inbound?: { readonly code: string; readonly message: string; readonly whatsappNumber?: string };
};
export type ChangePhoneResult = { readonly guest: GuestMe; readonly verification: PhoneVerificationStart };

// A suggestion the owner allowed the guest to see: never a rule name, reason, age or sign.
export type GuestSuggestion = {
  readonly ruleId: string;
  readonly actionKind: 'addon' | 'coupon' | 'note';
  readonly addon?: { readonly id: string; readonly name: string; readonly description: string; readonly priceLabel: string; readonly isChosen: boolean };
  readonly coupon?: { readonly id: string; readonly title: string; readonly text: string; readonly discountLabel: string; readonly code: string | null };
};

export type SuggestionPreviewBody = {
  readonly acceptsOffers: true;
  readonly kind: 'lodging' | 'event' | 'restaurant';
  readonly packageId: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly occasionKind: string | null;
  readonly booker: { readonly birthDate: string | null; readonly gender: string | null };
  readonly companions: readonly { readonly birthDate: string | null; readonly gender: string | null }[];
};

// `GET /guests/me/orders`: the guest's own orders (meals for the stay, table orders), newest first.
export type GuestOrderStatus = 'pending' | 'confirmed' | 'cancelled' | 'delivered';
export type GuestOrder = {
  readonly code: string; readonly reservationCode: string | null; readonly scheduledFor: string; readonly scheduledTime: string; readonly people: number; readonly status: GuestOrderStatus;
  readonly totalCents: number; readonly createdAt: string;
  // Where the money stands: paid at the restaurant, an online payment still to make, or paid online.
  readonly payment: { readonly mode: 'on_site' | 'online'; readonly status: OrderPaymentStatus; readonly method: OrderPayMethod | null; readonly paidAt: string | null };
  readonly items: readonly { readonly name: string; readonly quantity: number; readonly unitPriceCents: number; readonly note: string }[];
};

export type OrderPaymentStatus = 'on_site' | 'awaiting_payment' | 'paid';
export type OrderPayMethod = 'pix' | 'card';
// `GET|POST /guests/me/orders/:code/payment`: the same charge shapes the stay's payment screen draws, with the order's own state.
export type OrderPayment = {
  readonly code: string; readonly mode: 'on_site' | 'online'; readonly method: OrderPayMethod | null; readonly status: OrderPaymentStatus; readonly totalCents: number;
  readonly isOnlineAvailable: boolean; readonly pixDiscountPercent: number; readonly pixDiscountCents: number; readonly payment: GuestPayment | null;
};

// An NFS-e already issued for the guest's own stay; the file links last a few minutes.

export type GuestInvoice = {
  readonly id: string;
  readonly status: 'pending' | 'authorized' | 'rejected' | 'needs_taker_document' | 'failed' | 'cancelled';
  readonly number: string | null;
  readonly amountCents: number;
  readonly authorizedAt: string | null;
  readonly hasPdf: boolean;
  readonly hasXml: boolean;
};

// Minha conta > Perfil > Google Agenda (`GET /guests/me/google-calendar`; 404 when the company or the server does not offer it). `what` and `reason` come from the server in Portuguese.
export type GuestGoogleCalendar = {
  readonly isAvailable: true;
  readonly connection: null | { readonly status: string; readonly accountHint: string | null; readonly hasCalendar: boolean; readonly lastSyncedAt: string | null; readonly problem: string | null };
  readonly queue: { readonly pending: number; readonly retrying: number; readonly failed: number; readonly nextAttemptAt: string | null };
  readonly waiting: readonly { readonly id: string; readonly what: string; readonly whatKey: string; readonly attempts: number; readonly maximumAttempts: number; readonly nextAttemptAt: string }[];
  readonly failedJobs: readonly { readonly id: string; readonly what: string; readonly whatKey: string; readonly reason: string; readonly reasonKey: string; readonly attempts: number; readonly failedAt: string }[];
};
