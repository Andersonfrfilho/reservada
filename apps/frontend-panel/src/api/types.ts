// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type Role = 'owner' | 'manager' | 'front_desk';
export type Permission =
  | 'conversations:manage' | 'reservations:manage' | 'orders:manage' | 'catalog:read' | 'catalog:manage'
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

export type ConversationMode = 'bot' | 'waiting_human' | 'human';
export type ConversationSummary = {
  id: string;
  contact: { id: string; name: string; phone: string; phoneFormatted: string };
  mode: ConversationMode;
  state: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  unreadCount: number;
  handoffRequestedAt: string | null;
  handoffReason: string | null;
  assignedStaff: { id: string; name: string } | null;
  isWindowOpen: boolean;
};
export type ConversationDetail = ConversationSummary & {
  collectedSummary: { label: string; value: string }[];
  windowClosesAt: string | null;
};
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
export type SimulatorResult = { conversationId: string; messages: Message[] };

export type ReservationKind = 'lodging' | 'event';
export type ReservationStatus = 'pending' | 'confirmed' | 'refused' | 'cancelled';
export type ReservationChannel = 'whatsapp' | 'site' | 'panel';
export type ReservationInput = {
  kind: ReservationKind;
  packageId: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string | null;
  guests: number;
  notes: string;
};
export type Reservation = ReservationInput & {
  id: string;
  code: string;
  channel: ReservationChannel;
  status: ReservationStatus;
  statusNote: string;
  packageName: string | null;
  guestPhoneFormatted: string;
  conversationId: string | null;
  createdAt: string;
  updatedAt: string;
};
export type AuditEntry = {
  id: string;
  action: string;
  actorName: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  targetKind?: string;
  targetId?: string;
};
export type ReservationDetail = Reservation & { history: AuditEntry[] };
export type ReplySuggestion = { conversationId: string | null; text: string; isWindowOpen: boolean };
export type Pagination = { total: number; page: number; perPage: number };
export type Paged<TItem> = { data: TItem[]; pagination: Pagination };

export type OrderStatus = 'pending' | 'confirmed' | 'cancelled' | 'delivered';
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
  totalCents: number;
  items: { name: string; unitPriceCents: number; quantity: number }[];
  createdAt: string;
};

export type MenuItemInput = {
  category: string;
  name: string;
  description: string;
  priceCents: number;
  isAvailable: boolean;
  weekdays: number[];
  serveFrom: string | null;
  serveUntil: string | null;
  position: number;
};
export type MenuItem = MenuItemInput & { id: string; photoUrl: string | null };

export type PackageCategory = 'lodging' | 'event';
export type PackageInput = {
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

export type BotText = {
  key: string;
  label: string;
  description: string;
  body: string;
  defaultBody: string;
  isCustomized: boolean;
  placeholders: string[];
};
export type MenuAction =
  | 'lodging_packages' | 'event_packages' | 'restaurant_menu' | 'advance_order'
  | 'reservation_request' | 'faq' | 'human' | 'text_reply';
export type MenuOptionInput = {
  title: string;
  description: string;
  action: MenuAction;
  replyText: string;
  position: number;
  isPaused: boolean;
};
export type MenuOption = MenuOptionInput & { id: string };
export type FaqInput = { question: string; answer: string; keywords: string[]; isActive: boolean; position: number };
export type FaqEntry = FaqInput & { id: string };

export type BusinessHoursEntry = { weekday: number; opensAt: string; closesAt: string };
export type SocialLinks = { instagram?: string; facebook?: string; tiktok?: string; youtube?: string; whatsapp?: string };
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
export type SiteSettings = {
  socialLinks: SocialLinks;
  metaPixelId: string;
  googleTagId: string;
  announcement: Announcement;
};

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'inactive';
  lastLoginAt: string | null;
  createdAt: string;
};
