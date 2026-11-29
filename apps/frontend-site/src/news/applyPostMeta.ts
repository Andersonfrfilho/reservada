// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildPostMeta } from '@adatechnology/content-ui';

type PublicPost = Parameters<typeof buildPostMeta>[0];
type HeadEntry = { readonly attribute: 'name' | 'property' | 'rel'; readonly key: string; readonly value: string };

function writeEntry(entry: HeadEntry): HTMLElement {
  const element = document.createElement(entry.attribute === 'rel' ? 'link' : 'meta');
  element.setAttribute(entry.attribute, entry.key);
  element.setAttribute(entry.attribute === 'rel' ? 'href' : 'content', entry.value);
  element.dataset['postMeta'] = 'true';
  document.head.append(element);
  return element;
}

// Puts the post's title, description, canonical and Open Graph tags in the <head>; returns the cleanup.
export function applyPostMeta(params: { readonly post: PublicPost; readonly url: string; readonly siteName: string }): () => void {
  const { post, url, siteName } = params;
  const meta = buildPostMeta(post, { url, siteName });
  const previousTitle = document.title;
  document.title = meta.title;
  const { openGraph } = meta;
  const entries: HeadEntry[] = [
    { attribute: 'name', key: 'description', value: meta.description },
    { attribute: 'rel', key: 'canonical', value: meta.canonicalUrl },
    { attribute: 'property', key: 'og:type', value: openGraph.type },
    { attribute: 'property', key: 'og:title', value: openGraph.title },
    { attribute: 'property', key: 'og:description', value: openGraph.description },
    { attribute: 'property', key: 'og:url', value: openGraph.url },
    { attribute: 'property', key: 'og:site_name', value: siteName },
    { attribute: 'property', key: 'article:published_time', value: openGraph.publishedTime },
    { attribute: 'property', key: 'article:modified_time', value: openGraph.modifiedTime },
    ...(openGraph.image ? [{ attribute: 'property', key: 'og:image', value: openGraph.image } as const] : []),
    ...(openGraph.imageAlt ? [{ attribute: 'property', key: 'og:image:alt', value: openGraph.imageAlt } as const] : []),
    ...openGraph.tags.map((tag) => ({ attribute: 'property', key: 'article:tag', value: tag }) as const),
  ];
  const elements = entries.map(writeEntry);
  const descriptions = [...document.head.querySelectorAll('meta[name="description"]:not([data-post-meta]), link[rel="canonical"]:not([data-post-meta])')];
  descriptions.forEach((element) => element.remove());
  return () => {
    elements.forEach((element) => element.remove());
    descriptions.forEach((element) => document.head.append(element));
    document.title = previousTitle;
  };
}
