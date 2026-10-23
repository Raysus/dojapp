/** Global content (no grade) plus current and previous grades. Future titles stay hidden. */
export function isContentOpenToGrade(
  contentGradeOrder: number | null | undefined,
  studentOrder: number,
) {
  if (contentGradeOrder == null) return true;
  return contentGradeOrder <= studentOrder;
}

export type ContentScopeDojo = {
  id: string;
  styleId: string;
  organizationId: string | null;
};

export type ScopedContent = {
  styleId: string;
  dojoId: string | null;
  organizationId: string | null;
};

/**
 * Material a school can see: the style's global material (admin), its organization's material,
 * and its own. Other schools' material never leaks across.
 */
export function dojoContentWhere(dojo: ContentScopeDojo) {
  const scopes: Array<Record<string, string | null>> = [
    { dojoId: null, organizationId: null },
    { dojoId: dojo.id },
  ];
  if (dojo.organizationId)
    scopes.push({ dojoId: null, organizationId: dojo.organizationId });
  return { styleId: dojo.styleId, OR: scopes };
}

export function isContentInDojoScope(
  content: ScopedContent,
  dojo: ContentScopeDojo,
) {
  if (content.styleId !== dojo.styleId) return false;
  if (content.dojoId) return content.dojoId === dojo.id;
  if (content.organizationId)
    return content.organizationId === dojo.organizationId;
  return true;
}

export function studentContentWhere(
  dojo: ContentScopeDojo,
  studentOrder: number,
) {
  return {
    AND: [
      dojoContentWhere(dojo),
      { staffOnly: false },
      {
        OR: [
          { gradeId: null as string | null },
          { grade: { order: { lte: studentOrder } } },
        ],
      },
    ],
  };
}
