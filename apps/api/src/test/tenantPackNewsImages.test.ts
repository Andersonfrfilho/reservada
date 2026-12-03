// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { listBodyImagePaths, resolveBodyImages } from '@/modules/tenantPack/tenantPack.newsImages';

const BODY = 'Abertura\n\n![Na cidade](photos/a.webp)\n\nMeio ![externa](https://cdn.exemplo/x.png)\n\n![No campo](photos/b.webp)';

describe('news body images from the tenant pack', () => {
  test('lists only pack-relative images, in order', () => {
    expect(listBodyImagePaths(BODY)).toEqual(['photos/a.webp', 'photos/b.webp']);
    expect(listBodyImagePaths('![x](/v1/img/1) ![y](//cdn/y.png) ![z](data:image/png;base64,AA)')).toEqual([]);
  });

  test('uploads each pack image in order and keeps external links', async () => {
    const uploaded: string[] = [];
    const body = await resolveBodyImages({ body: BODY, existingBody: undefined, upload: async (path) => { uploaded.push(path); return `https://site/img/${uploaded.length}`; } });
    expect(uploaded).toEqual(['photos/a.webp', 'photos/b.webp']);
    expect(body).toBe('Abertura\n\n![Na cidade](https://site/img/1)\n\nMeio ![externa](https://cdn.exemplo/x.png)\n\n![No campo](https://site/img/2)');
  });

  test('a re-import reuses the URLs already in the post and uploads nothing', async () => {
    const existingBody = 'Texto antigo ![Na cidade](https://site/img/1) ![externa](https://cdn.exemplo/x.png) ![No campo](https://site/img/2)';
    let uploads = 0;
    const body = await resolveBodyImages({ body: BODY, existingBody, upload: async () => { uploads += 1; return 'https://site/novo'; } });
    expect(uploads).toBe(0);
    expect(listBodyImagePaths(body)).toEqual([]);
    expect(body).toContain('![Na cidade](https://site/img/1)');
    expect(body).toContain('![No campo](https://site/img/2)');
  });

  test('a different number of images uploads again', async () => {
    let uploads = 0;
    await resolveBodyImages({ body: BODY, existingBody: '![a](https://site/img/1)', upload: async () => { uploads += 1; return 'https://site/novo'; } });
    expect(uploads).toBe(2);
  });
  test('a swapped or reordered photo (different alt or caption in the slot) is uploaded again', async () => {
    const existingBody = '![No campo](https://site/img/2) ![externa](https://cdn.exemplo/x.png) ![Na cidade](https://site/img/1)';
    let uploads = 0;
    const body = await resolveBodyImages({ body: BODY, existingBody, upload: async () => `https://site/novo/${++uploads}` });
    expect(uploads).toBe(2);
    expect(body).toContain('![Na cidade](https://site/novo/1)');
  });

  test('a caption (quoted title) keeps the image in the upload and survives the path swap', async () => {
    const captioned = '![Na cidade](photos/a.webp "Antes da mudança")\n\n![No campo](photos/b.webp \'Depois\')';
    expect(listBodyImagePaths(captioned)).toEqual(['photos/a.webp', 'photos/b.webp']);
    let count = 0;
    const body = await resolveBodyImages({ body: captioned, existingBody: undefined, upload: async () => `https://site/img/${++count}` });
    expect(body).toBe('![Na cidade](https://site/img/1 "Antes da mudança")\n\n![No campo](https://site/img/2 \'Depois\')');
  });
});
