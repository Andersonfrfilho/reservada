// Copyright (c) 2026 Ada Technology. MIT License. Local copy of @adatechnology/site-preview-ui (same API); swap the import when the package is published.
export { useSitePreviewChannel } from './host/useSitePreviewChannel';
export type { UseSitePreviewChannelParams } from './host/useSitePreviewChannel';
export { usePreviewPan } from './host/usePreviewPan';
export { readPreviewScroll, writePreviewScroll } from './host/scrollMemory';
export { computePreviewScale, stepPreviewZoom, MAX_ZOOM, MIN_ZOOM, PREVIEW_DEVICES, ZOOM_STEP } from './host/layout';
export type { PreviewDevice, PreviewScaleParams, PreviewZoom } from './host/layout';
export {
  DEFAULT_PREVIEW_CHANNEL,
  PREVIEW_PROTOCOL_VERSION,
  PREVIEW_SECTION_ATTRIBUTE,
  parseGuestMessage,
  parseHostMessage,
  wrapGuestMessage,
  wrapHostMessage,
} from './protocol';
export type { GuestMessage, HostMessage } from './protocol';
