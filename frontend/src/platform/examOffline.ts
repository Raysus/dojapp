import {
  operationKeys,
  operationLock,
  readOperation,
  removeOperation,
  writeOperation,
} from "./operationsStorage";
import type {
  ExamBoardPending,
  ExamResult,
} from "../services/professor.service";
import type { RubricDraft } from "./examRubric";

export type ExamDraft = {
  actorId: string;
  dojoId: string;
  row: ExamBoardPending;
  draft: RubricDraft;
  result?: ExamResult;
  requestId: string;
  savedAt: string;
};
export type PreparedExam = {
  dojoId: string;
  savedAt: string;
  pending: ExamBoardPending[];
};
export const examBoardKey = (actor: string, dojo: string) =>
  `exam_board:${actor}:${dojo}`;
const draftKey = (actor: string, dojo: string, call: string) =>
  `exam_draft:${actor}:${dojo}:${call}`;
export const loadPreparedExam = (actor: string, dojo: string) =>
  readOperation<PreparedExam>(examBoardKey(actor, dojo));
export async function listExamDrafts(actor: string, dojo?: string) {
  const keys = await operationKeys(
    `exam_draft:${actor}:${dojo ? `${dojo}:` : ""}`,
  );
  const rows = await Promise.all(
    keys.map((key) => readOperation<ExamDraft>(key)),
  );
  return rows.filter(
    (row): row is ExamDraft =>
      !!row && row.actorId === actor && (!dojo || row.dojoId === dojo),
  );
}
export const saveExamDraft = (row: ExamDraft, expectedRequestId?: string) =>
  operationLock(draftKey(row.actorId, row.dojoId, row.row.id), async () => {
    const key = draftKey(row.actorId, row.dojoId, row.row.id);
    const previous = await readOperation<ExamDraft>(key);
    if ((previous?.requestId ?? undefined) !== expectedRequestId)
      throw new Error(
        "El borrador cambió en otra pestaña. Recarga antes de continuar para conservar ambas ediciones.",
      );
    await writeOperation(key, row);
  });
export const removeExamDraft = (row: ExamDraft) =>
  operationLock(draftKey(row.actorId, row.dojoId, row.row.id), async () => {
    const key = draftKey(row.actorId, row.dojoId, row.row.id);
    const current = await readOperation<ExamDraft>(key);
    if (current && current.requestId !== row.requestId) return false;
    await removeOperation(key);
    return true;
  });
