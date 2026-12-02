// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { canonicalPhone } from '@/shared/text/formatters';

import { pickStickerSource, readAspectRatio, renderStickerWebp } from './stickerImage';
import {
  DEFAULT_STICKER_SETTINGS, STICKER_MODE, STICKER_MODES, STICKER_RENDER_VERSION, STICKER_STYLE, STICKER_STYLES, type StickerMode, type StickerStyle,
} from './welcomeSticker.constant';
import { welcomeStickerDeliveries, welcomeStickerSettings } from '@/infra/database/schema/welcomeSticker';

export type WelcomeStickerView = {
  readonly isEnabled: boolean;
  readonly sendMode: StickerMode;
  readonly style: StickerStyle;
  // Whether the brand has a light (white) variant; "Versão clara" falls back to the logo without it.
  readonly hasLightVariant: boolean;
  // The robot's persona: the name it introduces itself with and the picture the sticker is drawn from (null = none set).
  readonly assistantName: string;
  readonly assistantAvatarUrl: string | null;
  // The cut-out figure that peeks from the site's WhatsApp button, and whether that peek is on (unset = on).
  readonly assistantFigureUrl: string | null;
  readonly isFabPeekEnabled: boolean;
  // `null` while the company has no logo or symbol to draw the sticker from.
  readonly previewUrl: string | null;
  readonly generatedAt: string | null;
};

type StickerSettings = { readonly isEnabled: boolean; readonly sendMode: StickerMode; readonly style: StickerStyle; readonly generatedAt: Date | null };

export type WelcomeStickerFile = { readonly mediaId: string; readonly bytes: Buffer };
export type WelcomeStickerDelivery = WelcomeStickerFile & { readonly publicUrl: string };

type BrandSource = { readonly mediaId: string; readonly bytes: Buffer };

function toStickerMode(value: string): StickerMode {
  return STICKER_MODES.find((mode) => mode === value) ?? DEFAULT_STICKER_SETTINGS.sendMode;
}

function toStickerStyle(value: string): StickerStyle {
  return STICKER_STYLES.find((style) => style === value) ?? DEFAULT_STICKER_SETTINGS.style;
}

// The default look is the logo outline; a company that gave the assistant a picture gets the round avatar unless it chose another look on purpose.
function effectiveStyle(params: { readonly style: StickerStyle; readonly hasAvatar: boolean }): StickerStyle {
  if (!params.hasAvatar) return params.style === STICKER_STYLE.AVATAR ? STICKER_STYLE.OUTLINE : params.style;
  return params.style === STICKER_STYLE.OUTLINE ? STICKER_STYLE.AVATAR : params.style;
}

export class WelcomeStickerService {
  private readonly pending = new Map<string, Promise<WelcomeStickerFile | undefined>>();

  constructor(
    private readonly database: Database,
    private readonly tenantsService: TenantsService,
    private readonly mediaStore: TenantMediaStore,
  ) {}

  async view(tenantId: string): Promise<WelcomeStickerView> {
    const file = await this.ensureCurrent({ tenantId, force: false });
    return this.toView({ tenantId, settings: await this.readSettings(tenantId), file });
  }

  async update(params: Omit<ActorParams, 'actorId'> & { readonly actorId: string | undefined; readonly isEnabled: boolean; readonly sendMode: StickerMode; readonly style?: StickerStyle | undefined; readonly assistantName?: string | undefined; readonly isFabPeekEnabled?: boolean | undefined }): Promise<WelcomeStickerView> {
    const { assistantName, isFabPeekEnabled } = params;
    if (assistantName !== undefined || isFabPeekEnabled !== undefined) {
      await this.tenantsService.mutateSiteSettings({ ...params, mutate: async (current) => ({
        ...current,
        assistant: { ...current.assistant, name: assistantName ?? current.assistant?.name ?? '', ...(isFabPeekEnabled === undefined ? {} : { isFabPeekEnabled }) },
      }) });
    }
    const values = { isEnabled: params.isEnabled, sendMode: params.sendMode, ...(params.style ? { style: params.style } : {}), updatedAt: new Date() };
    await this.database.insert(welcomeStickerSettings).values({ tenantId: params.tenantId, ...values })
      .onConflictDoUpdate({ target: welcomeStickerSettings.tenantId, set: values });
    await this.audit({ ...params, change: 'updated' });
    return this.view(params.tenantId);
  }

  async regenerate(params: ActorParams): Promise<WelcomeStickerView> {
    const file = await this.ensureCurrent({ tenantId: params.tenantId, force: true });
    await this.audit({ ...params, change: 'regenerated' });
    return this.toView({ tenantId: params.tenantId, settings: await this.readSettings(params.tenantId), file });
  }

  // The sticker to send now, or nothing: switched off, no brand image, or (first contact only) this phone already got it.
  async resolveToSend(params: { readonly tenantId: string; readonly phone: string }): Promise<WelcomeStickerDelivery | undefined> {
    const settings = await this.readSettings(params.tenantId);
    if (!settings.isEnabled) return undefined;
    const file = await this.ensureCurrent({ tenantId: params.tenantId, force: false });
    if (!file) return undefined;
    const isNewContact = await this.claimDelivery(params);
    if (settings.sendMode === STICKER_MODE.FIRST_CONTACT && !isNewContact) return undefined;
    const { slug } = await this.tenantsService.findById(params.tenantId);
    return { ...file, publicUrl: buildTenantMediaUrl({ slug, mediaId: file.mediaId }) };
  }

  private async claimDelivery(params: { readonly tenantId: string; readonly phone: string }): Promise<boolean> {
    const claimed = await this.database.insert(welcomeStickerDeliveries)
      .values({ tenantId: params.tenantId, phone: canonicalPhone(params.phone.replace(/\D/g, '')) })
      .onConflictDoNothing().returning({ phone: welcomeStickerDeliveries.phone });
    return claimed.length > 0;
  }

  private async readSettings(tenantId: string): Promise<StickerSettings> {
    const [row] = await this.database.select().from(welcomeStickerSettings).where(eq(welcomeStickerSettings.tenantId, tenantId));
    return {
      isEnabled: row?.isEnabled ?? DEFAULT_STICKER_SETTINGS.isEnabled,
      sendMode: row ? toStickerMode(row.sendMode) : DEFAULT_STICKER_SETTINGS.sendMode,
      style: row ? toStickerStyle(row.style) : DEFAULT_STICKER_SETTINGS.style,
      generatedAt: row?.generatedAt ?? null,
    };
  }

  private async toView(params: { readonly tenantId: string; readonly settings: StickerSettings; readonly file: WelcomeStickerFile | undefined }): Promise<WelcomeStickerView> {
    const { slug, siteSettings } = await this.tenantsService.findById(params.tenantId);
    const avatarId = siteSettings.brand?.assistantAvatarId;
    const figureId = siteSettings.brand?.assistantFigureId;
    return {
      isEnabled: params.settings.isEnabled, sendMode: params.settings.sendMode, style: effectiveStyle({ style: params.settings.style, hasAvatar: Boolean(avatarId) }),
      hasLightVariant: Boolean(siteSettings.brand?.lightId),
      assistantName: siteSettings.assistant?.name ?? '', assistantAvatarUrl: avatarId ? buildTenantMediaUrl({ slug, mediaId: avatarId }) : null,
      assistantFigureUrl: figureId ? buildTenantMediaUrl({ slug, mediaId: figureId }) : null, isFabPeekEnabled: siteSettings.assistant?.isFabPeekEnabled ?? true,
      previewUrl: params.file ? buildTenantMediaUrl({ slug, mediaId: params.file.mediaId }) : null,
      generatedAt: params.file && params.settings.generatedAt ? params.settings.generatedAt.toISOString() : null,
    };
  }

  // One generation at a time per company: two first messages at once would otherwise draw and store the sticker twice.
  private ensureCurrent(params: { readonly tenantId: string; readonly force: boolean }): Promise<WelcomeStickerFile | undefined> {
    const key = `${params.tenantId}:${params.force}`;
    const running = this.pending.get(key) ?? this.generateIfOutdated(params).finally(() => this.pending.delete(key));
    this.pending.set(key, running);
    return running;
  }

  private async generateIfOutdated(params: { readonly tenantId: string; readonly force: boolean }): Promise<WelcomeStickerFile | undefined> {
    const [row] = await this.database.select().from(welcomeStickerSettings).where(eq(welcomeStickerSettings.tenantId, params.tenantId));
    const savedStyle = row ? toStickerStyle(row.style) : DEFAULT_STICKER_SETTINGS.style;
    const { siteSettings } = await this.tenantsService.findById(params.tenantId);
    const style = effectiveStyle({ style: savedStyle, hasAvatar: Boolean(siteSettings.brand?.assistantAvatarId) });
    const source = await this.loadBrandSource({ tenantId: params.tenantId, style });
    if (!source) return undefined;
    const sourceKey = `${STICKER_RENDER_VERSION}:${style}:${source.mediaId}`;
    if (!params.force && row?.mediaId && row.sourceKey === sourceKey) {
      const stored = await this.mediaStore.find({ tenantId: params.tenantId, mediaId: row.mediaId });
      if (stored) return { mediaId: row.mediaId, bytes: stored.bytes };
    }
    return this.drawAndStore({ tenantId: params.tenantId, sourceKey, source, style, previousMediaId: row?.mediaId ?? undefined });
  }

  private async drawAndStore(params: { readonly tenantId: string; readonly sourceKey: string; readonly source: BrandSource; readonly style: StickerStyle; readonly previousMediaId: string | undefined }): Promise<WelcomeStickerFile> {
    const bytes = await renderStickerWebp({ bytes: params.source.bytes, style: params.style });
    const mediaId = await this.database.transaction(async (executor) => {
      const { id } = await this.mediaStore.save({ tenantId: params.tenantId, bytes, executor });
      const values = { mediaId: id, sourceKey: params.sourceKey, generatedAt: new Date(), updatedAt: new Date() };
      await executor.insert(welcomeStickerSettings).values({ tenantId: params.tenantId, ...values })
        .onConflictDoUpdate({ target: welcomeStickerSettings.tenantId, set: values });
      if (params.previousMediaId) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: params.previousMediaId, executor });
      return id;
    });
    return { mediaId, bytes };
  }

  // The light variant when the style asks for it and it exists; otherwise the logo, or the symbol when the logo is too wide
  // for a square. Always the company's own image, never the product's.
  private async loadBrandSource(params: { readonly tenantId: string; readonly style: StickerStyle }): Promise<BrandSource | undefined> {
    const { tenantId } = params;
    const { siteSettings } = await this.tenantsService.findById(tenantId);
    const { logoId, markId, lightId, assistantAvatarId } = siteSettings.brand ?? {};
    const avatar = params.style === STICKER_STYLE.AVATAR && assistantAvatarId ? await this.mediaStore.find({ tenantId, mediaId: assistantAvatarId }) : undefined;
    if (avatar && assistantAvatarId) return { mediaId: assistantAvatarId, bytes: avatar.bytes };
    const light = params.style === STICKER_STYLE.LIGHT && lightId ? await this.mediaStore.find({ tenantId, mediaId: lightId }) : undefined;
    if (light && lightId) return { mediaId: lightId, bytes: light.bytes };
    const logo = logoId ? await this.mediaStore.find({ tenantId, mediaId: logoId }) : undefined;
    const choice = pickStickerSource({
      hasLogo: logo !== undefined, hasMark: Boolean(markId), logoAspectRatio: logo ? await readAspectRatio(logo.bytes) : undefined,
    });
    if (choice === 'logo' && logoId && logo) return { mediaId: logoId, bytes: logo.bytes };
    const mark = choice === 'mark' && markId ? await this.mediaStore.find({ tenantId, mediaId: markId }) : undefined;
    return mark && markId ? { mediaId: markId, bytes: mark.bytes } : undefined;
  }

  private async audit(params: Omit<ActorParams, 'actorId'> & { readonly actorId: string | undefined; readonly change: string }): Promise<void> {
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.BOT_SETTINGS_CHANGED, metadata: { welcomeSticker: params.change },
    });
  }
}
