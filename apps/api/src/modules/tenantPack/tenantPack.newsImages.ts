// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Optional quoted title (`"legenda"` or `'legenda'`) is the photo caption: it must survive the path swap.
const MARKDOWN_IMAGE_PATTERN = /!\[([^\]]*)\]\(([^)\s]+)(\s+(?:"[^"]*"|'[^']*'))?\)/g;
const EXTERNAL_SOURCE_PATTERN = /^(https?:)?\/\//;

export type ResolveBodyImagesParams = {
  readonly body: string;
  readonly existingBody: string | undefined;
  readonly upload: (path: string) => Promise<string | undefined>;
};

function listImageSources(body: string): string[] {
  return [...body.matchAll(MARKDOWN_IMAGE_PATTERN)].map((match) => match[2] ?? '');
}

function isPackPath(source: string): boolean {
  return !EXTERNAL_SOURCE_PATTERN.test(source) && !source.startsWith('/') && !source.startsWith('data:');
}

// Pack-relative images written in a post body (`![legenda](photos/x.webp)`), in order of appearance.
export function listBodyImagePaths(body: string): string[] {
  return listImageSources(body).filter(isPackPath);
}

// Same position, same image: an already imported body keeps its URLs, so a re-import uploads nothing again.
async function resolveSources(params: ResolveBodyImagesParams): Promise<string[]> {
  const sources = listImageSources(params.body);
  const existing = params.existingBody === undefined ? [] : listImageSources(params.existingBody);
  const canReuse = existing.length === sources.length;
  const resolved: string[] = [];
  for (const [index, source] of sources.entries()) {
    if (!isPackPath(source)) resolved.push(source);
    else if (canReuse && !isPackPath(existing[index] ?? '')) resolved.push(existing[index] ?? source);
    else resolved.push((await params.upload(source)) ?? source);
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
