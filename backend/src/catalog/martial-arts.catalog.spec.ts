import { CATALOG_STYLES } from '../../prisma/catalog';

describe('martial arts catalog', () => {
  const arts = [...new Set(CATALOG_STYLES.map((style) => style.art))].sort(
    (a, b) => a.localeCompare(b, 'es'),
  );

  it('lists martial arts, and keeps styles under the art', () => {
    expect(arts).not.toContain('Shotokan');
    expect(arts).not.toContain('Goju-ryu');
    expect(arts).not.toContain('Wushu (Duanwei)');
    expect(
      CATALOG_STYLES.filter((style) => style.art === 'Karate')
        .map((style) => style.name)
        .sort(),
    ).toEqual([
      'Goju-ryu',
      'Isshinryu',
      'Kyokushin',
      'Shito-ryu',
      'Shotokan',
      'Wado-ryu',
    ]);
    expect(
      CATALOG_STYLES.filter((style) => style.art === 'Taekwondo')
        .map((style) => style.name)
        .sort(),
    ).toEqual(['Taekwondo ITF', 'Taekwondo WT']);
    expect(
      CATALOG_STYLES.find((style) => style.name === 'Wushu (Duanwei)')?.art,
    ).toBe('Kung fu');
  });

  it('covers the arts a school can sign up for', () => {
    expect(arts).toEqual(
      [
        'Aikido',
        'Artes marciales mixtas',
        'Boxeo',
        'Capoeira',
        'Esgrima',
        'Hapkido',
        'Iaido',
        'Jiu-jitsu brasileño',
        'Jiu-jitsu tradicional',
        'Judo',
        'Karate',
        'Kendo',
        'Kickboxing',
        'Kobudo',
        'Krav maga',
        'Kung fu',
        'Lucha olímpica',
        'Muay thai',
        'Sambo',
        'Tai chi',
        'Taekwondo',
        'Wing chun',
      ].sort((a, b) => a.localeCompare(b, 'es')),
    );
  });

  it('gives every style its own grades', () => {
    const names = CATALOG_STYLES.map((style) => style.name);
    expect(new Set(names).size).toBe(names.length);
    for (const style of CATALOG_STYLES) {
      expect(style.art.trim().length).toBeGreaterThan(0);
      expect(style.grades.length).toBeGreaterThan(0);
      expect(new Set(style.grades).size).toBe(style.grades.length);
    }
  });
});
