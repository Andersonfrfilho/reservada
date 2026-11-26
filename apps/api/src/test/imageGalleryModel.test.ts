// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { MAXIMUM_PHOTO_BYTES } from '@/modules/catalog/productImages';

import { checkImageFile, describeMove, moveItem, planUploads } from '../../../frontend-panel/src/ui/imageGallery/galleryModel';

const limits = { maximumImages: 3, maximumBytes: MAXIMUM_PHOTO_BYTES, acceptedTypes: ['image/png', 'image/webp', 'image/jpeg'] } as const;
const file = (name: string, type: string, size = 10): File => new File([new Uint8Array(size)], name, { type });

describe('galeria de fotos: regras do cliente iguais às da API', () => {
  test('aceita PNG, WebP e JPEG até o limite da API e recusa o resto com motivo', () => {
    expect(checkImageFile({ file: file('a.png', 'image/png'), limits })).toBeUndefined();
    expect(checkImageFile({ file: file('a.png', 'image/png', MAXIMUM_PHOTO_BYTES), limits })).toBeUndefined();
    expect(checkImageFile({ file: file('a.png', 'image/png', MAXIMUM_PHOTO_BYTES + 1), limits })).toBe('Passa de 2 MB.');
    expect(checkImageFile({ file: file('a.svg', 'image/svg+xml'), limits })).toBe('Use PNG, WebP ou JPEG.');
    expect(checkImageFile({ file: file('a.png', 'image/png', 0), limits })).toBe('O arquivo está vazio.');
  });

  test('o lote respeita o que cabe na área: o resto é recusado arquivo a arquivo', () => {
    const plan = planUploads({ files: [file('1.png', 'image/png'), file('2.pdf', 'application/pdf'), file('3.jpg', 'image/jpeg'), file('4.webp', 'image/webp')], currentCount: 1, limits });
    expect(plan.accepted.map((entry) => entry.name)).toEqual(['1.png', '3.jpg']);
    expect(plan.rejected).toEqual([{ name: '2.pdf', reason: 'Use PNG, WebP ou JPEG.' }, { name: '4.webp', reason: 'Limite de 3 fotos nesta área.' }]);
  });

  test('mover uma foto muda só a posição dela, e o aviso diz onde ficou', () => {
    expect(moveItem({ ids: ['a', 'b', 'c', 'd'], fromIndex: 0, toIndex: 2 })).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem({ ids: ['a', 'b', 'c', 'd'], fromIndex: 3, toIndex: 0 })).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem({ ids: ['a', 'b'], fromIndex: 5, toIndex: 0 })).toEqual(['a', 'b']);
    expect(describeMove({ title: 'Galeria', toIndex: 1, total: 4 })).toBe('Galeria: foto movida para a posição 2 de 4.');
  });
});
