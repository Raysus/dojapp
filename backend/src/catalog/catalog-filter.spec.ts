import {
  catalogProductWhere,
  isProductVisibleToChannel,
  type CatalogChannel,
  type ProductRow,
} from './catalog-filter';

const temuco: CatalogChannel = {
  shopEnabled: true,
  dojoId: 'dojo-temuco',
  organizationId: null,
  dojoOrganizationId: 'org-oikka',
};

const oikka: CatalogChannel = {
  shopEnabled: true,
  dojoId: null,
  organizationId: 'org-oikka',
  dojoOrganizationId: null,
};

const dojapp: CatalogChannel = {
  shopEnabled: false,
  dojoId: 'dojo-temuco',
  organizationId: null,
  dojoOrganizationId: 'org-oikka',
};

const gi: ProductRow = {
  dojoId: 'dojo-temuco',
  organizationId: 'org-oikka',
  featured: false,
  active: true,
  visibility: 'PUBLIC',
};

const seminario: ProductRow = {
  dojoId: null,
  organizationId: 'org-oikka',
  featured: true,
  active: true,
  visibility: 'PUBLIC',
};

const seminarioNotFeatured: ProductRow = {
  ...seminario,
  featured: false,
};

const otherDojoGi: ProductRow = {
  dojoId: 'dojo-la',
  organizationId: 'org-oikka',
  featured: false,
  active: true,
  visibility: 'PUBLIC',
};

describe('isProductVisibleToChannel', () => {
  it('Temuco sees its gi and a featured org seminar', () => {
    expect(isProductVisibleToChannel(temuco, gi)).toBe(true);
    expect(isProductVisibleToChannel(temuco, seminario)).toBe(true);
  });

  it('Temuco does not see another dojo product or a non-featured org item', () => {
    expect(isProductVisibleToChannel(temuco, otherDojoGi)).toBe(false);
    expect(isProductVisibleToChannel(temuco, seminarioNotFeatured)).toBe(false);
  });

  it('OIKKA sees org catalog, not a dojo gi', () => {
    expect(isProductVisibleToChannel(oikka, seminario)).toBe(true);
    expect(isProductVisibleToChannel(oikka, gi)).toBe(false);
    expect(isProductVisibleToChannel(oikka, seminarioNotFeatured)).toBe(true);
  });

  it('DojApp android with shop off lists nothing', () => {
    expect(isProductVisibleToChannel(dojapp, gi)).toBe(false);
    expect(isProductVisibleToChannel(dojapp, seminario)).toBe(false);
  });

  it('inactive or private products never appear', () => {
    expect(isProductVisibleToChannel(temuco, { ...gi, active: false })).toBe(
      false,
    );
    expect(
      isProductVisibleToChannel(temuco, { ...gi, visibility: 'PRIVATE' }),
    ).toBe(false);
  });
});

describe('catalogProductWhere', () => {
  it('returns an empty-id filter when shop is disabled', () => {
    expect(catalogProductWhere(dojapp)).toEqual({ id: { in: [] } });
  });

  it('scopes dojo channels to own products plus featured org public items', () => {
    expect(catalogProductWhere(temuco)).toMatchObject({
      active: true,
      OR: [
        { dojoId: 'dojo-temuco' },
        {
          dojoId: null,
          organizationId: 'org-oikka',
          featured: true,
          visibility: 'PUBLIC',
        },
      ],
    });
  });
});
