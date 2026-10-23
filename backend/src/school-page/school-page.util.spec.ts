import {
  instagramHandle,
  metaTags,
  shareDescription,
  slotLabel,
  whatsappNumber,
} from './school-page.util';

describe('school page utils', () => {
  it('labels a class slot in Spanish', () => {
    expect(
      slotLabel({
        weekday: 1,
        startTime: '19:30',
        endTime: '21:00',
        name: 'Adultos',
      }),
    ).toBe('Lunes 19:30–21:00 · Adultos');
    expect(
      slotLabel({
        weekday: 6,
        startTime: '10:30',
        endTime: null,
        name: 'Todos',
      }),
    ).toBe('Sábado 10:30 · Todos');
  });

  it('reads an instagram handle from @, plain text or a URL', () => {
    expect(instagramHandle('@kaizen.dojo')).toBe('kaizen.dojo');
    expect(instagramHandle('https://www.instagram.com/kaizen_dojo/')).toBe(
      'kaizen_dojo',
    );
    expect(instagramHandle('no vale con espacios')).toBeNull();
  });

  it('normalizes Chilean phones for wa.me', () => {
    expect(whatsappNumber('9 1234 5678')).toBe('56912345678');
    expect(whatsappNumber('+56 9 1234 5678')).toBe('56912345678');
    expect(whatsappNumber('1234 5678')).toBe('56912345678');
    expect(whatsappNumber('123')).toBeNull();
  });

  it('uses the about text for the share description, or a generic line', () => {
    const base = {
      name: 'Dojo Kaizen',
      pageCity: 'Ñuñoa',
      styleName: 'Kyokushin',
    };
    expect(shareDescription({ ...base, pageAbout: null })).toBe(
      'Kyokushin en Ñuñoa. Horario, contacto y clase de prueba de Dojo Kaizen.',
    );
    const long = shareDescription({ ...base, pageAbout: 'a '.repeat(200) });
    expect(long.length).toBeLessThanOrEqual(180);
    expect(long.endsWith('…')).toBe(true);
  });

  it('escapes the tags and marks hidden pages as noindex', () => {
    const html = metaTags({
      title: 'Dojo "Kaizen" <3',
      description: 'x & y',
      url: 'https://dojirapp.cl/e/k',
      index: false,
    });
    expect(html).toContain('<title>Dojo &quot;Kaizen&quot; &lt;3</title>');
    expect(html).toContain('content="x &amp; y"');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(
      metaTags({ title: 't', description: 'd', url: 'u', index: true }),
    ).not.toContain('noindex');
  });
});
