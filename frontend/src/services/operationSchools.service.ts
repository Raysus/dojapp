import { getMyDojos } from './dojos.service';
import { readOperation, writeOperation, schoolCacheKey, type OperationSchool } from '../platform/operationsStorage';
import { currentOperationActor } from './operationSession';

export const cachedOperationSchools = (actorId: string) => readOperation<OperationSchool[]>(schoolCacheKey(actorId));
export async function refreshOperationSchools(actorId: string) {
  const schools = ((await getMyDojos()) as Array<OperationSchool & { myRole?: string }>).filter(school => school.myRole === 'PROFESSOR' || school.myRole === 'INSTRUCTOR').map(({ id, name }) => ({ id, name }));
  if (currentOperationActor() !== actorId) throw new Error('La cuenta cambió. Abre la misma cuenta para preparar la jornada.');
  await writeOperation(schoolCacheKey(actorId), schools);
  return schools;
}
