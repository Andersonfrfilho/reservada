import { describe, expect, test } from 'bun:test';

import { formatPhoneDisplay } from './phoneMask';

describe('formatPhoneDisplay', () => {
  test('formats a mobile number with country code', () => expect(formatPhoneDisplay('5516993056772')).toBe('+55 (16) 99305-6772'));
  test('formats a number without country code', () => expect(formatPhoneDisplay('16993056772')).toBe('+55 (16) 99305-6772'));
  test('formats a landline', () => expect(formatPhoneDisplay('551633334444')).toBe('+55 (16) 3333-4444'));
  test('leaves unknown shapes as stored', () => expect(formatPhoneDisplay('12345')).toBe('12345'));
});
