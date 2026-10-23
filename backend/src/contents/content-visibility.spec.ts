import {
  dojoContentWhere,
  isContentInDojoScope,
  isContentOpenToGrade,
  studentContentWhere,
} from './content-visibility';

const dojo = { id: 'dojo-1', styleId: 'style-1', organizationId: 'org-1' };

describe('student content visibility', () => {
  it('lets everyone see global material', () => {
    expect(isContentOpenToGrade(null, 1)).toBe(true);
    expect(isContentOpenToGrade(undefined, 4)).toBe(true);
  });

  it('opens current and previous grades only', () => {
    expect(isContentOpenToGrade(2, 2)).toBe(true);
    expect(isContentOpenToGrade(1, 2)).toBe(true);
    expect(isContentOpenToGrade(3, 2)).toBe(false);
  });

  it('builds a query that hides future grades and staff-only material', () => {
    expect(studentContentWhere(dojo, 2)).toEqual({
      AND: [
        dojoContentWhere(dojo),
        { staffOnly: false },
        { OR: [{ gradeId: null }, { grade: { order: { lte: 2 } } }] },
      ],
    });
  });
});

describe('content scope', () => {
  it('lists global, organization and own-school material', () => {
    expect(dojoContentWhere(dojo)).toEqual({
      styleId: 'style-1',
      OR: [
        { dojoId: null, organizationId: null },
        { dojoId: 'dojo-1' },
        { dojoId: null, organizationId: 'org-1' },
      ],
    });
  });

  it('skips the organization scope for a school without one', () => {
    expect(dojoContentWhere({ ...dojo, organizationId: null }).OR).toHaveLength(
      2,
    );
  });

  it('keeps another school material out', () => {
    const base = { styleId: 'style-1', dojoId: null, organizationId: null };
    expect(isContentInDojoScope(base, dojo)).toBe(true);
    expect(isContentInDojoScope({ ...base, dojoId: 'dojo-1' }, dojo)).toBe(
      true,
    );
    expect(isContentInDojoScope({ ...base, dojoId: 'dojo-2' }, dojo)).toBe(
      false,
    );
    expect(
      isContentInDojoScope({ ...base, organizationId: 'org-1' }, dojo),
    ).toBe(true);
    expect(
      isContentInDojoScope({ ...base, organizationId: 'org-2' }, dojo),
    ).toBe(false);
    expect(isContentInDojoScope({ ...base, styleId: 'style-2' }, dojo)).toBe(
      false,
    );
  });
});
