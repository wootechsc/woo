import { describe, it, expect } from 'vitest';
import {
  extractNormalizedPhone,
  isLikelyLidDigits,
  isPlaceholderContactName,
  isUsablePushName,
  pickPushName,
} from './waha-identity';

describe('waha-identity', () => {
  it('extracts and normalizes Brazilian phone numbers from JIDs and raw phones', () => {
    expect(extractNormalizedPhone('5548988003260@c.us')).toBe('5548988003260');
    expect(extractNormalizedPhone('+5548988003260')).toBe('5548988003260');
    expect(extractNormalizedPhone('554888003260@s.whatsapp.net')).toBe('5548988003260');
    expect(extractNormalizedPhone('5548988003260:12@s.whatsapp.net')).toBe('5548988003260');
  });

  it('rejects @lid, @g.us, status@broadcast, and LID-like 14-15 digit numbers', () => {
    expect(extractNormalizedPhone('247931416395799@lid')).toBe('');
    expect(extractNormalizedPhone('247931416395799@c.us')).toBe('');
    expect(extractNormalizedPhone('11163022704704@c.us')).toBe('');
    expect(extractNormalizedPhone('247931416395799')).toBe('');
    expect(extractNormalizedPhone('11163022704704')).toBe('');
    expect(extractNormalizedPhone('120363405489123766@g.us')).toBe('');
    expect(extractNormalizedPhone('status@broadcast')).toBe('');
    expect(isLikelyLidDigits('247931416395799')).toBe(true);
    expect(isLikelyLidDigits('11163022704704')).toBe(true);
    expect(isLikelyLidDigits('5548988003260')).toBe(false);
  });

  it('picks real pushNames and rejects phone numbers, LIDs, JIDs, and blocked instance names', () => {
    expect(isUsablePushName('Paulo Silva')).toBe(true);
    expect(isUsablePushName('5548988003260')).toBe(false);
    expect(isUsablePushName('+55 48 98800-3260')).toBe(false);
    expect(isUsablePushName('247931416395799')).toBe(false);
    expect(isUsablePushName('247931416395799@lid')).toBe(false);
    expect(isUsablePushName('Paulo 3260', ['Paulo 3260'])).toBe(false);

    expect(
      pickPushName(['5548988003260', 'Paulo 3260', 'Maria Souza'], ['Paulo 3260'])
    ).toBe('Maria Souza');
  });

  it('detects placeholder contact names that should be healed when a pushName arrives', () => {
    expect(isPlaceholderContactName('')).toBe(true);
    expect(isPlaceholderContactName('5548988003260')).toBe(true);
    expect(isPlaceholderContactName('+5548988003260')).toBe(true);
    expect(isPlaceholderContactName('247931416395799')).toBe(true);
    expect(
      isPlaceholderContactName('Paulo 3260', { channelName: 'Paulo 3260' })
    ).toBe(true);
    expect(isPlaceholderContactName('Maria Souza', { phone: '5548988003260' })).toBe(false);
  });
});
