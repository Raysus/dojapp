import { describe, expect, it } from 'vitest';
import { followUpMessage, whatsappLink, whatsappNumber } from './whatsapp';

describe('whatsapp helpers', () => {
  it('normalizes Chilean mobile numbers', () => {
    expect(whatsappNumber('+56 9 1234 5678')).toBe('56912345678');
    expect(whatsappNumber('9 1234 5678')).toBe('56912345678');
    expect(whatsappNumber('1234 5678')).toBe('56912345678');
    expect(whatsappNumber('+54 9 11 2345 6789')).toBe('5491123456789');
    expect(whatsappNumber('123')).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });

  it('builds a wa.me link with the message', () => {
    expect(whatsappLink('912345678', 'Hola dojo')).toBe('https://wa.me/56912345678?text=Hola%20dojo');
    expect(whatsappLink('', 'x')).toBeNull();
  });

  it('writes a warm message with the next class', () => {
    const text = followUpMessage({
      kind: 'inactive',
      studentName: 'Camila Rojas',
      toGuardian: false,
      dojoName: 'Shodan',
      nextClass: { name: 'Adultos', weekday: 4, startTime: '19:30' },
    });
    expect(text).toContain('¡Hola Camila!');
    expect(text).toContain('echamos de menos');
    expect(text).toContain('jueves a las 19:30 (Adultos)');
  });

  it('talks to the guardian about the kid', () => {
    const text = followUpMessage({
      kind: 'beginner',
      studentName: 'Tomás',
      toGuardian: true,
      dojoName: 'Shodan',
      nextClass: null,
    });
    expect(text).toContain('por Tomás');
    expect(text).toContain('primeras clases');
  });
});
