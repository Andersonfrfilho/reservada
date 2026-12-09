import { describe, expect, test } from 'bun:test';

import { readPayLinkKey } from './payLinkSession';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } };
}

describe('chave do link de pagamento', () => {
  test('lê reserva e token do endereço e guarda para recarregar a página', () => {
    const storage = memoryStorage();
    expect(readPayLinkKey({ search: '?reserva=RES-ABC&t=123.abc', storage })).toEqual({ code: 'RES-ABC', token: '123.abc' });
    expect(readPayLinkKey({ search: '', storage })).toEqual({ code: 'RES-ABC', token: '123.abc' });
  });
  test('sem os dois parâmetros e sem nada guardado não há chave', () => {
    expect(readPayLinkKey({ search: '?reserva=RES-ABC', storage: memoryStorage() })).toBeUndefined();
    expect(readPayLinkKey({ search: '', storage: memoryStorage() })).toBeUndefined();
  });
  test('valor guardado estragado é ignorado', () => {
    const storage = memoryStorage();
    storage.setItem('reservada:pay-link', '{lixo');
    expect(readPayLinkKey({ search: '', storage })).toBeUndefined();
  });
});
