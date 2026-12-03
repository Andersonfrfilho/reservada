// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Optional quoted title (`"legenda"` or `'legenda'`) is the photo caption: it must survive the path swap.
const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)\]\(([^)\s]+)(\s+(?:"[^"]*"|'[^']*'))?\)/g;
const EXTERNAL_SOURCE_PATTERN = /^(https?:)?\/\//;

export type ResolveBodyImagesParams = {
  readonly body: string;
  readonly existingBody: string | undefined;
  readonly upload: (path: string) => Promise<string | undefined>;
};

type BodyImage = { readonly alt: string; readonly source: string; readonly title: string };

function listImages(body: string): BodyImage[] {
  return [...body.matchAll(MARKDOWN_IMAGE_PATTERN)].map((match) => ({ alt: match[1] ?? '', source: match[2] ?? '', title: match[3] ?? '' }));
}

function listImageSources(body: string): string[] {
  return listImages(body).map((image) => image.source);
}

// Same slot, same alt and caption: treated as the same photo. A swapped or reordered photo changes its text and is re-uploaded.
function findReusableUrl(params: { readonly image: BodyImage; readonly previous: BodyImage | undefined }): string | undefined {
  const { image, previous } = params;
  if (!previous || isPackPath(previous.source)) return undefined;
  return previous.alt === image.alt && previous.title === image.title ? previous.source : undefined;
}

function isPackPath(source: string): boolean {
  return !EXTERNAL_SOURCE_PATTERN.test(source) && !source.startsWith('/') && !source.startsWith('data:');
}

// Pack-relative images written in a post body (`![legenda](photos/x.webp)`), in order of appearance.
export function listBodyImagePaths(body: string): string[] {
  return listImageSources(body).filter(isPackPath);
}

// An already imported body keeps its URLs, so a re-import uploads nothing again.
async function resolveSources(params: ResolveBodyImagesParams): Promise<string[]> {
  const images = listImages(params.body);
  const existing = params.existingBody === undefined ? [] : listImages(params.existingBody);
  const canReuse = existing.length === images.length;
  const resolved: string[] = [];
  for (const [index, image] of images.entries()) {
    const reusable = canReuse ? findReusableUrl({ image, previous: existing[index] }) : undefined;
    if (!isPackPath(image.source)) resolved.push(image.source);
    else if (reusable) resolved.push(reusable);
    else resolved.push((await params.upload(image.source)) ?? image.source);
  }
  return resolved;
}

// Uploads run one by one on purpose: the order of the images in the body is the order of the files.
export async function resolveBodyImages(params: ResolveBodyImagesParams): Promise<string> {
  const resolved = await resolveSources(params);
  let index = 0;
  return params.body.replace(MARKDOWN_IMAGE_PATTERN, (_match, alt: string, _source: string, title: string | undefined) =>
    `![${alt}](${resolved[index++] ?? ''}${title ?? ''})`,
  );
}
