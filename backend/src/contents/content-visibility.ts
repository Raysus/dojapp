/** Global content (no grade) plus current and previous grades. Future titles stay hidden. */
export function isContentOpenToGrade(
  contentGradeOrder: number | null | undefined,
  studentOrder: number,
) {
  if (contentGradeOrder == null) return true
  return contentGradeOrder <= studentOrder
}

export function studentContentWhere(styleId: string, studentOrder: number) {
  return {
    styleId,
    OR: [
      { gradeId: null as string | null },
      { grade: { order: { lte: studentOrder } } },
    ],
  }
}
