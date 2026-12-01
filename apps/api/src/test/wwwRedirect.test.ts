// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { redirectWwwHost } from '@/infra/http/wwwRedirect';

describe('redirectWwwHost', () => {
  test('www vai em 301 para o domínio sem www, em https, com o mesmo caminho e query', () => {
    const response = redirectWwwHost(new Request('http://www.exemplo.test/cardapio?x=1&y=dois'));
    expect(response?.status).toBe(301);
    expect(response?.headers.get('location')).toBe('https://exemplo.test/cardapio?x=1&y=dois');
  });

  test('a raiz do www vai para a raiz do domínio', () => {
    expect(redirectWwwHost(new Request('https://www.exemplo.test/'))?.headers.get('location')).toBe('https://exemplo.test/');
  });

  test('host sem www segue sem redirecionar, inclusive subdomínios que só contêm www no meio', () => {
    expect(redirectWwwHost(new Request('https://exemplo.test/cardapio?x=1'))).toBeUndefined();
    expect(redirectWwwHost(new Request('https://staging.exemplo.test/'))).toBeUndefined();
    expect(redirectWwwHost(new Request('https://wwwexemplo.test/'))).toBeUndefined();
  });
});
